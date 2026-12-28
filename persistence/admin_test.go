package persistence

import (
	"context"
	"strings"
	"time"

	"github.com/navidrome/navidrome/core/auth"
	"github.com/navidrome/navidrome/model"
	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

var _ = Describe("AdminStore and Role Policy", func() {
	var ctx context.Context
	var store *AdminStore
	var users model.UserRepository

	BeforeEach(func() {
		ctx = GinkgoT().Context()
		store = NewAdminStore(GetDBXBuilder())
		users = NewUserRepository(GetDBXBuilder())
	})

	It("encrypts TOTP secrets at rest, prevents step replay, and consumes recovery codes once", func() {
		u := model.User{ID: "totp-user-1", UserName: "totp-user-1", Name: "TOTP", NewPassword: "pw"}
		Expect(users.Put(ctx, &u)).To(Succeed())
		DeferCleanup(func() {
			_, _ = GetDBXBuilder().NewQuery("DELETE FROM user WHERE id = 'totp-user-1'").Execute()
		})

		secret, err := auth.GenerateTOTPSecret()
		Expect(err).NotTo(HaveOccurred())
		Expect(store.SaveTOTPPending(ctx, u.ID, secret)).To(Succeed())

		var rawSecret string
		Expect(GetDBXBuilder().NewQuery("SELECT totp_secret FROM user WHERE id = 'totp-user-1'").Row(&rawSecret)).To(Succeed())
		Expect(rawSecret).NotTo(BeEmpty())
		Expect(rawSecret).NotTo(Equal(secret))

		plain, hashed, err := auth.GenerateRecoveryCodes()
		Expect(err).NotTo(HaveOccurred())
		Expect(store.EnableTOTP(ctx, u.ID, 100, hashed)).To(Succeed())

		u.Name = "Renamed"
		Expect(users.Put(ctx, &u)).To(Succeed())

		state, err := store.GetTOTPState(ctx, u.ID)
		Expect(err).NotTo(HaveOccurred())
		Expect(state.Enabled).To(BeTrue())
		Expect(state.Secret).To(Equal(secret))

		Expect(store.ConsumeTOTPStep(ctx, u.ID, 100)).To(BeFalse())
		Expect(store.ConsumeTOTPStep(ctx, u.ID, 101)).To(BeTrue())
		Expect(store.ConsumeTOTPStep(ctx, u.ID, 101)).To(BeFalse())

		Expect(store.ConsumeRecoveryCode(ctx, u.ID, strings.ToLower(strings.ReplaceAll(plain[0], "-", "")))).To(BeTrue())
		Expect(store.ConsumeRecoveryCode(ctx, u.ID, plain[0])).To(BeFalse())
	})

	It("manages sessions with single and global revocation and bumps token epoch", func() {
		u := model.User{ID: "sess-user-1", UserName: "sess-user-1", Name: "Sess", NewPassword: "pw"}
		Expect(users.Put(ctx, &u)).To(Succeed())
		DeferCleanup(func() {
			_, _ = GetDBXBuilder().NewQuery("DELETE FROM user WHERE id = 'sess-user-1'").Execute()
		})

		now := time.Now().UTC()
		s1 := &model.UserSession{UserID: u.ID, Label: "Laptop", IP: "127.0.0.1", AuthMethod: "password", ExpiresAt: now.Add(time.Hour)}
		s2 := &model.UserSession{UserID: u.ID, Label: "Phone", IP: "127.0.0.2", AuthMethod: "google", ExpiresAt: now.Add(time.Hour)}
		Expect(store.CreateSession(ctx, s1)).To(Succeed())
		Expect(store.CreateSession(ctx, s2)).To(Succeed())
		Expect(store.IsSessionActive(ctx, s1.ID, u.ID, now)).To(BeTrue())
		Expect(store.CountActiveUserSessions(ctx, u.ID, now)).To(Equal(2))

		revoked, err := store.RevokeSession(ctx, s1.ID, u.ID)
		Expect(err).NotTo(HaveOccurred())
		Expect(revoked).To(BeTrue())
		Expect(store.IsSessionActive(ctx, s1.ID, u.ID, now)).To(BeFalse())

		epoch, count, err := store.RevokeAllUserSessions(ctx, u.ID, "")
		Expect(err).NotTo(HaveOccurred())
		Expect(count).To(Equal(int64(1)))
		Expect(epoch).To(Equal(1))
		Expect(store.IsSessionActive(ctx, s2.ID, u.ID, now)).To(BeFalse())
	})

	It("records audit events while scrubbing sensitive fields", func() {
		DeferCleanup(func() {
			_, _ = GetDBXBuilder().NewQuery("DELETE FROM admin_audit_log WHERE action = 'test.scrub'").Execute()
		})
		Expect(store.RecordAudit(ctx, "a1", "admin", "test.scrub", "user", "u1", "127.0.0.1", map[string]any{
			"role":     "moderator",
			"password": "secret-password",
			"secret":   "totp-secret",
			"token":    "jwt-token",
			"code":     "123456",
		})).To(Succeed())

		events, total, err := store.ListAudit(ctx, "test.scrub", "", "", 10, 0)
		Expect(err).NotTo(HaveOccurred())
		Expect(total).To(Equal(int64(1)))
		Expect(events[0].Details).To(ContainSubstring("moderator"))
		Expect(events[0].Details).NotTo(ContainSubstring("secret-password"))
		Expect(events[0].Details).NotTo(ContainSubstring("totp-secret"))
		Expect(events[0].Details).NotTo(ContainSubstring("jwt-token"))
		Expect(events[0].Details).NotTo(ContainSubstring("123456"))
	})
})
