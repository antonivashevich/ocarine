package server

import (
	"context"
	"crypto/hmac"
	"crypto/sha1"
	"encoding/base32"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/navidrome/navidrome/conf"
	"github.com/navidrome/navidrome/core/auth"
	"github.com/navidrome/navidrome/db"
	"github.com/navidrome/navidrome/model"
	"github.com/navidrome/navidrome/persistence"
	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

func testTOTPCode(secret string, t time.Time) string {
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

var _ = Describe("Admin auth controls, 2FA login, device limits and password reset", func() {
	var ctx context.Context
	var ds model.DataStore
	var store *persistence.AdminStore

	BeforeEach(func() {
		ctx = GinkgoT().Context()
		dir := GinkgoT().TempDir()
		conf.Update(func(c *conf.Options) {
			c.DataFolder = conf.NewDir(dir)
			c.SessionTimeout = time.Hour
		})
		ds = persistence.New(db.Db())
		auth.Init(ctx, ds)
		store = persistence.NewAdminStoreFromDB(db.Db())
		Expect(store.SaveAuthPolicy(ctx, persistence.DefaultAuthPolicy())).To(Succeed())
		Expect(os.WriteFile(filepath.Join(dir, "email-registration.json"),
			[]byte(`{"enabled":true,"host":"mail.example.org","port":587,"from":"sender@example.org"}`), 0600)).To(Succeed())
	})

	It("requires 2FA challenge for password and social login when enabled", func() {
		u := model.User{UserName: "mfauser", Name: "MFA", Email: "mfa@example.org", NewPassword: "strong-password-123", Role: model.RoleOwner, IsAdmin: true}
		Expect(ds.User().Put(ctx, &u)).To(Succeed())
		secret, err := auth.GenerateTOTPSecret()
		Expect(err).NotTo(HaveOccurred())
		Expect(store.SaveTOTPPending(ctx, u.ID, secret)).To(Succeed())
		plain, hashed, err := auth.GenerateRecoveryCodes()
		Expect(err).NotTo(HaveOccurred())
		Expect(store.EnableTOTP(ctx, u.ID, 0, hashed)).To(Succeed())

		w := httptest.NewRecorder()
		req := httptest.NewRequestWithContext(ctx, http.MethodPost, "/auth/login", strings.NewReader(`{"username":"mfauser","password":"strong-password-123"}`))
		doLogin(ds, "mfauser", "strong-password-123", w, req)
		Expect(w.Code).To(Equal(http.StatusOK))
		var resp map[string]any
		Expect(json.Unmarshal(w.Body.Bytes(), &resp)).To(Succeed())
		Expect(resp["twoFactorRequired"]).To(BeTrue())
		Expect(resp).NotTo(HaveKey("token"))
		challenge := resp["challenge"].(string)

		bad := httptest.NewRecorder()
		verifyTwoFactorHandler(ds)(bad, httptest.NewRequestWithContext(ctx, http.MethodPost, "/auth/2fa/verify",
			strings.NewReader(fmt.Sprintf(`{"challenge":%q,"code":"invalid"}`, challenge))))
		Expect(bad.Code).To(Equal(http.StatusUnauthorized))

		good := httptest.NewRecorder()
		code := testTOTPCode(secret, time.Now())
		verifyTwoFactorHandler(ds)(good, httptest.NewRequestWithContext(ctx, http.MethodPost, "/auth/2fa/verify",
			strings.NewReader(fmt.Sprintf(`{"challenge":%q,"code":%q}`, challenge, code))))
		Expect(good.Code).To(Equal(http.StatusOK))
		var authResp map[string]any
		Expect(json.Unmarshal(good.Body.Bytes(), &authResp)).To(Succeed())
		Expect(authResp["token"]).NotTo(BeEmpty())
		Expect(authResp["sessionId"]).NotTo(BeEmpty())
		Expect(authResp["role"]).To(Equal(model.RoleOwner))

		data := fmt.Sprintf(`{"origin":"https://music.example.org","google":{"clientID":"web","clientSecret":"secret","users":{"ext-sub":%q}}}`, u.ID)
		Expect(os.WriteFile(filepath.Join(conf.Server().DataFolder.String(), "social-login.json"), []byte(data), 0600)).To(Succeed())
		results.Set("social-ticket", loginResult{"google", "ext-sub", "web", ""}, time.Minute)
		sreq := httptest.NewRequestWithContext(ctx, http.MethodGet, "/app/", nil)
		sreq.AddCookie(&http.Cookie{Name: "__Host-nd_result", Value: "social-ticket"})
		app := map[string]any{}
		socialIndex(httptest.NewRecorder(), sreq, ds, app)
		Expect(app).NotTo(HaveKey("socialAuth"))
		Expect(app).To(HaveKey("socialTwoFactor"))

		socialChallenge := app["socialTwoFactor"].(map[string]any)["challenge"].(string)
		rw := httptest.NewRecorder()
		verifyTwoFactorHandler(ds)(rw, httptest.NewRequestWithContext(ctx, http.MethodPost, "/auth/2fa/verify",
			strings.NewReader(fmt.Sprintf(`{"challenge":%q,"code":%q}`, socialChallenge, plain[0]))))
		Expect(rw.Code).To(Equal(http.StatusOK))
	})

	It("keeps sign-in available when new registrations are paused", func() {
		dir := conf.Server().DataFolder.String()
		config := `{"origin":"https://music.example.org","google":{"clientID":"web","clientSecret":"test","allowRegistration":true}}`
		Expect(os.WriteFile(filepath.Join(dir, "social-login.json"), []byte(config), 0600)).To(Succeed())
		policy := persistence.DefaultAuthPolicy()
		policy.RegistrationPaused = true
		Expect(store.SaveAuthPolicy(ctx, policy)).To(Succeed())
		_, enabled := registrationSettings(ctx)
		Expect(enabled).To(BeFalse())
		providers := readSocialConfig(ctx).providers()
		Expect(providers).To(HaveKey("google"))
		Expect(providers["google"].AllowRegistration).To(BeFalse())
		policy.RegistrationPaused = false
		Expect(store.SaveAuthPolicy(ctx, policy)).To(Succeed())
		_, enabled = registrationSettings(ctx)
		Expect(enabled).To(BeTrue())
		Expect(readSocialConfig(ctx).providers()["google"].AllowRegistration).To(BeTrue())
	})

	It("enforces device session limits and dynamic registration/provider toggles", func() {
		policy := persistence.DefaultAuthPolicy()
		policy.MaxSessionsPerUser = 1
		policy.EmailRegistrationEnabled = false
		policy.GoogleEnabled = false
		Expect(store.SaveAuthPolicy(ctx, policy)).To(Succeed())

		_, enabled := registrationSettings(ctx)
		Expect(enabled).To(BeFalse())

		data := `{"origin":"https://music.example.org","google":{"clientID":"web","clientSecret":"secret"}}`
		Expect(os.WriteFile(filepath.Join(conf.Server().DataFolder.String(), "social-login.json"), []byte(data), 0600)).To(Succeed())
		Expect(readSocialConfig(ctx).providers()).NotTo(HaveKey("google"))

		u := model.User{UserName: "limited", Name: "Limited", NewPassword: "password-123456"}
		Expect(ds.User().Put(ctx, &u)).To(Succeed())

		w1 := httptest.NewRecorder()
		doLogin(ds, "limited", "password-123456", w1, httptest.NewRequestWithContext(ctx, http.MethodPost, "/auth/login", nil))
		Expect(w1.Code).To(Equal(http.StatusOK))

		w2 := httptest.NewRecorder()
		doLogin(ds, "limited", "password-123456", w2, httptest.NewRequestWithContext(ctx, http.MethodPost, "/auth/login", nil))
		Expect(w2.Code).To(Equal(http.StatusTooManyRequests))
	})

	It("rejects bot honeypot submissions and resets password while revoking sessions", func() {
		u := model.User{UserName: "resetme", Name: "Reset", Email: "resetme@example.org", NewPassword: "old-password-1234"}
		Expect(ds.User().Put(ctx, &u)).To(Succeed())
		sess := &model.UserSession{UserID: u.ID, Label: "Old", IP: "127.0.0.1", AuthMethod: "password", ExpiresAt: time.Now().Add(time.Hour)}
		Expect(store.CreateSession(ctx, sess)).To(Succeed())

		var sentCode string
		resets := newPasswordResets(ds)
		resets.send = func(_ context.Context, _ registrationMail, _ string, code string) error {
			sentCode = code
			return nil
		}

		hw := httptest.NewRecorder()
		hreq := httptest.NewRequestWithContext(ctx, http.MethodPost, "/auth/password/reset/code",
			strings.NewReader(`{"email":"resetme@example.org","website":"spam.example"}`))
		hreq.Header.Set("Content-Type", "application/json")
		resets.handler(false)(hw, hreq)
		Expect(hw.Code).To(Equal(http.StatusBadRequest))
		Expect(sentCode).To(BeEmpty())

		rw := httptest.NewRecorder()
		rreq := httptest.NewRequestWithContext(ctx, http.MethodPost, "/auth/password/reset/code",
			strings.NewReader(`{"email":"resetme@example.org"}`))
		rreq.Header.Set("Content-Type", "application/json")
		resets.handler(false)(rw, rreq)
		Expect(rw.Code).To(Equal(http.StatusNoContent))
		Expect(sentCode).To(MatchRegexp("^[0-9]{6}$"))

		vw := httptest.NewRecorder()
		vreq := httptest.NewRequestWithContext(ctx, http.MethodPost, "/auth/password/reset/verify",
			strings.NewReader(fmt.Sprintf(`{"email":"resetme@example.org","code":%q,"password":"new-password-1234"}`, sentCode)))
		vreq.Header.Set("Content-Type", "application/json")
		resets.handler(true)(vw, vreq)
		Expect(vw.Code).To(Equal(http.StatusNoContent))
		Expect(store.IsSessionActive(ctx, sess.ID, u.ID, time.Now().UTC())).To(BeFalse())
		old, err := validateLogin(ctx, ds.User(), u.UserName, "old-password-1234")
		Expect(err).NotTo(HaveOccurred())
		Expect(old).To(BeNil())
		current, err := validateLogin(ctx, ds.User(), u.UserName, "new-password-1234")
		Expect(err).NotTo(HaveOccurred())
		Expect(current).NotTo(BeNil())
		Expect(current.ID).To(Equal(u.ID))
	})
})
