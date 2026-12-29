package nativeapi

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha1"
	"encoding/base32"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"time"

	"github.com/navidrome/navidrome/conf"
	"github.com/navidrome/navidrome/core/auth"
	"github.com/navidrome/navidrome/db"
	"github.com/navidrome/navidrome/model"
	"github.com/navidrome/navidrome/persistence"
	"github.com/navidrome/navidrome/server"
	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

func totpAt(secret string, t time.Time) string {
	key, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(secret)
	Expect(err).NotTo(HaveOccurred())
	var counter [8]byte
	binary.BigEndian.PutUint64(counter[:], uint64(t.UTC().Unix()/30))
	mac := hmac.New(sha1.New, key)
	mac.Write(counter[:])
	sum := mac.Sum(nil)
	off := sum[len(sum)-1] & 0x0f
	code := (uint32(sum[off]&0x7f) << 24) |
		(uint32(sum[off+1]) << 16) |
		(uint32(sum[off+2]) << 8) |
		uint32(sum[off+3])
	return fmt.Sprintf("%06d", code%1000000)
}

var _ = Describe("Admin and Security native API routes", func() {
	var ctx context.Context
	var ds model.DataStore
	var router http.Handler
	var store *persistence.AdminStore
	var owner, admin, user model.User
	var ownerToken, adminToken, userToken string

	BeforeEach(func() {
		ctx = GinkgoT().Context()
		conf.Update(func(c *conf.Options) {
			c.DataFolder = conf.NewDir(GinkgoT().TempDir())
			c.EnableSharing = false
			c.SessionTimeout = time.Hour
		})
		ds = persistence.New(db.Db())
		auth.Init(ctx, ds)
		store = persistence.NewAdminStoreFromDB(db.Db())
		router = server.JWTVerifier(newTestRouter(ds, nil, nil, nil))

		owner = model.User{ID: "api-owner", UserName: "api-owner", Name: "Owner", Role: model.RoleOwner, IsAdmin: true, NewPassword: "pw"}
		admin = model.User{ID: "api-admin", UserName: "api-admin", Name: "Admin", Role: model.RoleAdmin, IsAdmin: true, NewPassword: "pw"}
		user = model.User{ID: "api-user", UserName: "api-user", Name: "User", Role: model.RoleUser, NewPassword: "pw"}
		Expect(ds.User().Put(ctx, &owner)).To(Succeed())
		Expect(ds.User().Put(ctx, &admin)).To(Succeed())
		Expect(ds.User().Put(ctx, &user)).To(Succeed())
		DeferCleanup(func() {
			_, _ = db.Db().ExecContext(ctx, "DELETE FROM user WHERE id IN ('api-owner','api-admin','api-user')")
			_, _ = db.Db().ExecContext(ctx, "DELETE FROM admin_audit_log")
		})

		var err error
		ownerToken, err = auth.CreateToken(&owner)
		Expect(err).NotTo(HaveOccurred())
		adminToken, err = auth.CreateToken(&admin)
		Expect(err).NotTo(HaveOccurred())
		userToken, err = auth.CreateToken(&user)
		Expect(err).NotTo(HaveOccurred())
	})

	It("blocks non-admins from admin endpoints", func() {
		for _, path := range []string{"/admin/overview", "/admin/auth-settings", "/admin/audit", "/admin/sessions"} {
			w := httptest.NewRecorder()
			router.ServeHTTP(w, createAuthenticatedRequest(http.MethodGet, path, nil, userToken))
			Expect(w.Code).To(Equal(http.StatusForbidden), path)
		}
	})

	It("restricts privileged accounts until enrollment", func() {
		for _, token := range []string{adminToken, ownerToken} {
			w := httptest.NewRecorder()
			router.ServeHTTP(w, createAuthenticatedRequest(http.MethodGet, "/admin/overview", nil, token))
			Expect(w.Code).To(Equal(http.StatusForbidden))
		}
	})

	It("returns overview, updates auth settings, and writes audit entries", func() {
		for _, id := range []string{admin.ID, owner.ID} {
			Expect(store.SaveTOTPPending(ctx, id, "JBSWY3DPEHPK3PXP")).To(Succeed())
			Expect(store.EnableTOTP(ctx, id, 1, nil)).To(Succeed())
		}
		body := bytes.NewBufferString(`{"registrationPaused":true,"emailRegistrationEnabled":false,"maxSessionsPerUser":5}`)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, createAuthenticatedRequest(http.MethodPut, "/admin/auth-settings", body, adminToken))
		Expect(w.Code).To(Equal(http.StatusOK))
		var settings model.AuthSettings
		Expect(json.Unmarshal(w.Body.Bytes(), &settings)).To(Succeed())
		Expect(settings.RegistrationPaused).To(BeTrue())
		Expect(settings.EmailRegistrationEnabled).To(BeFalse())
		Expect(settings.MaxSessionsPerUser).To(Equal(5))

		ow := httptest.NewRecorder()
		router.ServeHTTP(ow, createAuthenticatedRequest(http.MethodGet, "/admin/overview", nil, ownerToken))
		Expect(ow.Code).To(Equal(http.StatusOK))
		var overview model.AdminOverview
		Expect(json.Unmarshal(ow.Body.Bytes(), &overview)).To(Succeed())
		Expect(overview.TotalUsers).To(BeNumerically(">=", 3))
		Expect(overview.GoVersion).NotTo(BeEmpty())

		aw := httptest.NewRecorder()
		router.ServeHTTP(aw, createAuthenticatedRequest(http.MethodGet, "/admin/audit?action=admin.auth_settings.updated", nil, ownerToken))
		Expect(aw.Code).To(Equal(http.StatusOK))
		Expect(aw.Body.String()).To(ContainSubstring("admin.auth_settings.updated"))
	})

	It("supports 2FA setup/enable, blocks privileged self-disable, and allows owner reset", func() {
		Expect(store.SaveAuthPolicy(ctx, persistence.DefaultAuthPolicy())).To(Succeed())

		sw := httptest.NewRecorder()
		router.ServeHTTP(sw, createAuthenticatedRequest(http.MethodPost, "/security/2fa/setup", nil, ownerToken))
		Expect(sw.Code).To(Equal(http.StatusOK))
		var setup map[string]string
		Expect(json.Unmarshal(sw.Body.Bytes(), &setup)).To(Succeed())

		code := totpAt(setup["secret"], time.Now())
		ew := httptest.NewRecorder()
		router.ServeHTTP(ew, createAuthenticatedRequest(http.MethodPost, "/security/2fa/enable",
			bytes.NewBufferString(fmt.Sprintf(`{"code":%q}`, code)), ownerToken))
		Expect(ew.Code).To(Equal(http.StatusOK))

		var enabled map[string]any
		Expect(json.Unmarshal(ew.Body.Bytes(), &enabled)).To(Succeed())
		Expect(enabled["subsonicSalt"]).NotTo(BeEmpty())
		Expect(enabled["subsonicToken"]).NotTo(BeEmpty())
		Expect(enabled["recoveryCodes"]).To(HaveLen(auth.RecoveryCodeCount))
		Expect(ew.Header().Get("Cache-Control")).To(ContainSubstring("no-store"))

		stale := httptest.NewRecorder()
		router.ServeHTTP(stale, createAuthenticatedRequest(http.MethodGet, "/admin/overview", nil, ownerToken))
		Expect(stale.Code).To(Equal(http.StatusUnauthorized))
		ownerToken = ew.Header().Get("X-ND-Authorization")
		Expect(ownerToken).NotTo(BeEmpty())
		overview := httptest.NewRecorder()
		router.ServeHTTP(overview, createAuthenticatedRequest(http.MethodGet, "/admin/overview", nil, ownerToken))
		Expect(overview.Code).To(Equal(http.StatusOK))
		repeat := httptest.NewRecorder()
		router.ServeHTTP(repeat, createAuthenticatedRequest(http.MethodPost, "/security/2fa/setup", nil, ownerToken))
		Expect(repeat.Code).To(Equal(http.StatusConflict))
		state, err := store.GetTOTPState(ctx, owner.ID)
		Expect(err).NotTo(HaveOccurred())
		Expect(state.Enabled).To(BeTrue())
		Expect(state.Secret).To(Equal(setup["secret"]))
		Expect(state.RecoveryCodes).To(HaveLen(auth.RecoveryCodeCount))

		dw := httptest.NewRecorder()
		router.ServeHTTP(dw, createAuthenticatedRequest(http.MethodPost, "/security/2fa/disable",
			bytes.NewBufferString(fmt.Sprintf(`{"code":%q}`, code)), ownerToken))
		Expect(dw.Code).To(Equal(http.StatusForbidden))

		Expect(store.SaveTOTPPending(ctx, admin.ID, "JBSWY3DPEHPK3PXP")).To(Succeed())
		Expect(store.EnableTOTP(ctx, admin.ID, 1, nil)).To(Succeed())
		rw := httptest.NewRecorder()
		router.ServeHTTP(rw, createAuthenticatedRequest(http.MethodPost, "/admin/users/"+owner.ID+"/reset-2fa", nil, adminToken))
		Expect(rw.Code).To(Equal(http.StatusForbidden))

		orw := httptest.NewRecorder()
		router.ServeHTTP(orw, createAuthenticatedRequest(http.MethodPost, "/admin/users/"+owner.ID+"/reset-2fa", nil, ownerToken))
		Expect(orw.Code).To(Equal(http.StatusOK))
		afterReset := httptest.NewRecorder()
		router.ServeHTTP(afterReset, createAuthenticatedRequest(http.MethodGet, "/security/2fa", nil, ownerToken))
		Expect(afterReset.Code).To(Equal(http.StatusUnauthorized))
		Expect(orw.Body.String()).To(ContainSubstring(`"twoFactorEnabled":false`))
	})
})
