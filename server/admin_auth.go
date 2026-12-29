package server

import (
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"math/big"
	"mime"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/deluan/rest"
	"github.com/jellydator/ttlcache/v3"
	"github.com/navidrome/navidrome/conf"
	"github.com/navidrome/navidrome/consts"
	"github.com/navidrome/navidrome/core/auth"
	"github.com/navidrome/navidrome/db"
	"github.com/navidrome/navidrome/log"
	"github.com/navidrome/navidrome/model"
	"github.com/navidrome/navidrome/persistence"
)

type twoFactorChallenge struct {
	userID     string
	username   string
	authMethod string
	remaining  int
	ip         string
}

var (
	twoFactorMu         sync.Mutex
	twoFactorChallenges = ttlcache.New(ttlcache.WithCapacity[string, *twoFactorChallenge](2048), ttlcache.WithDisableTouchOnHit[string, *twoFactorChallenge]())
)

func adminStore() *persistence.AdminStore {
	return persistence.NewAdminStoreFromDB(db.Db())
}

// AuthProviderPresence reports which external auth configs are present without exposing secrets.
func AuthProviderPresence() model.AuthSettings {
	mailCfg, ok := mailFileSettings()
	emailConfigured := ok && mailCfg.Enabled
	raw := readRawSocialConfig()
	providers := raw.providers()
	google, googleConfigured := providers["google"]
	apple, appleConfigured := providers["apple"]
	return model.AuthSettings{
		EmailRegistrationConfigured:  emailConfigured,
		GoogleConfigured:             googleConfigured,
		AppleConfigured:              appleConfigured,
		GoogleRegistrationConfigured: google.AllowRegistration,
		AppleRegistrationConfigured:  apple.AllowRegistration,
	}
}

func clientIP(r *http.Request) string {
	if r == nil {
		return ""
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil {
		return host
	}
	return r.RemoteAddr
}

func clientLabel(r *http.Request) string {
	if r == nil {
		return ""
	}
	ua := strings.TrimSpace(r.UserAgent())
	if len(ua) > 120 {
		ua = ua[:120]
	}
	return ua
}

func createTwoFactorChallenge(user *model.User, authMethod, ip string) (string, error) {
	ticket := rand.Text()
	twoFactorMu.Lock()
	twoFactorChallenges.Set(ticket, &twoFactorChallenge{
		userID:     user.ID,
		username:   user.UserName,
		authMethod: authMethod,
		remaining:  5,
		ip:         ip,
	}, 5*time.Minute)
	twoFactorMu.Unlock()
	return ticket, nil
}

func issueSessionPayload(ctx context.Context, user *model.User, authMethod string, r *http.Request) (map[string]any, int, string) {
	store := adminStore()
	policy := store.LoadAuthPolicy(ctx)
	now := time.Now().UTC()
	ip := clientIP(r)
	if policy.MaxSessionsPerUser > 0 {
		active, err := store.CountActiveUserSessions(ctx, user.ID, now)
		if err != nil {
			return nil, http.StatusInternalServerError, "Unknown error authenticating user. Please try again"
		}
		if active >= policy.MaxSessionsPerUser {
			_ = store.RecordAudit(ctx, user.ID, user.UserName, "auth.login.device_limit", "user", user.ID, ip, map[string]any{
				"active": active,
				"limit":  policy.MaxSessionsPerUser,
			})
			return nil, http.StatusTooManyRequests, "Device limit reached. Revoke an existing session to sign in."
		}
	}
	sess := &model.UserSession{
		UserID:     user.ID,
		Label:      clientLabel(r),
		IP:         ip,
		AuthMethod: authMethod,
		CreatedAt:  now,
		LastSeenAt: now,
		ExpiresAt:  now.Add(conf.Server().SessionTimeout),
	}
	if err := store.CreateSession(ctx, sess); err != nil {
		log.Error(ctx, "Could not create user session", "user", user.UserName, err)
		return nil, http.StatusInternalServerError, "Unknown error authenticating user. Please try again"
	}
	tokenString, err := auth.CreateSessionToken(user, sess.ID)
	if err != nil {
		return nil, http.StatusInternalServerError, "Unknown error authenticating user. Please try again"
	}
	payload := buildAuthPayload(user)
	payload["token"] = tokenString
	payload["sessionId"] = sess.ID
	payload["role"] = user.EffectiveRole()
	payload["twoFactorEnabled"] = user.TwoFactorEnabled
	payload["twoFactorSetupRequired"] = model.IsAdminRole(user.EffectiveRole()) && !user.TwoFactorEnabled
	_ = store.RecordAudit(ctx, user.ID, user.UserName, "auth.login.succeeded", "session", sess.ID, ip, map[string]any{
		"method": authMethod,
	})
	return payload, http.StatusOK, ""
}

func verifyTwoFactorHandler(ds model.DataStore) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		var input struct {
			Challenge string `json:"challenge"`
			Code      string `json:"code"`
		}
		if json.NewDecoder(r.Body).Decode(&input) != nil || input.Challenge == "" || strings.TrimSpace(input.Code) == "" {
			_ = rest.RespondWithError(w, http.StatusBadRequest, "Invalid verification request")
			return
		}
		twoFactorMu.Lock()
		item := twoFactorChallenges.Get(input.Challenge)
		if item == nil || item.Value().remaining <= 0 {
			twoFactorMu.Unlock()
			_ = rest.RespondWithError(w, http.StatusUnauthorized, "Verification expired or invalid")
			return
		}
		ch := *item.Value()
		item.Value().remaining--
		remaining := item.Value().remaining
		twoFactorMu.Unlock()

		ctx := r.Context()
		store := adminStore()
		ip := clientIP(r)
		state, err := store.GetTOTPState(ctx, ch.userID)
		if err != nil || !state.Enabled {
			_ = rest.RespondWithError(w, http.StatusUnauthorized, "Verification expired or invalid")
			return
		}
		usedRecovery := false
		verified := false
		if step, ok := auth.VerifyTOTP(state.Secret, input.Code, time.Now(), state.LastStep); ok {
			consumed, err := store.ConsumeTOTPStep(ctx, ch.userID, step)
			if err == nil && consumed {
				verified = true
			}
		} else if matched, err := store.ConsumeRecoveryCode(ctx, ch.userID, input.Code); err == nil && matched {
			verified = true
			usedRecovery = true
		}
		if !verified {
			if remaining <= 0 {
				twoFactorMu.Lock()
				twoFactorChallenges.Delete(input.Challenge)
				twoFactorMu.Unlock()
			}
			_ = store.RecordAudit(ctx, ch.userID, ch.username, "auth.login.2fa_failed", "user", ch.userID, ip, map[string]any{
				"method": ch.authMethod,
			})
			_ = rest.RespondWithError(w, http.StatusUnauthorized, "Invalid verification code")
			return
		}
		twoFactorMu.Lock()
		twoFactorChallenges.Delete(input.Challenge)
		twoFactorMu.Unlock()

		u, err := ds.User().Get(ctx, ch.userID)
		if err != nil || u == nil {
			_ = rest.RespondWithError(w, http.StatusUnauthorized, "Account unavailable")
			return
		}
		user, err := ds.User().FindByUsernameWithPassword(ctx, u.UserName)
		if err != nil || user == nil || user.ID != ch.userID {
			_ = rest.RespondWithError(w, http.StatusUnauthorized, "Account unavailable")
			return
		}
		_ = ds.User().UpdateLastLoginAt(ctx, user.ID)
		if usedRecovery {
			_ = store.RecordAudit(ctx, user.ID, user.UserName, "auth.2fa.recovery_used", "user", user.ID, ip, nil)
		}
		payload, status, msg := issueSessionPayload(ctx, user, ch.authMethod, r)
		if status != http.StatusOK {
			_ = rest.RespondWithError(w, status, msg)
			return
		}
		_ = rest.RespondWithJSON(w, http.StatusOK, payload)
	}
}

func passwordResetMessage(from, to, code string, now time.Time) ([]byte, error) {
	id, err := randomHex(12)
	if err != nil {
		return nil, err
	}
	domain := mailboxDomain(from)
	if domain == "" {
		return nil, errors.New("missing sender domain")
	}
	plain := fmt.Sprintf(
		"From: Ocarine <%s>\r\nTo: <%s>\r\nSubject: Your Ocarine password reset code\r\nDate: %s\r\nMessage-ID: <%s@%s>\r\nMIME-Version: 1.0\r\nAuto-Submitted: auto-generated\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\nHello,\r\n\r\nYour Ocarine password reset code is %s.\r\n\r\nThe code expires in 10 minutes and can be used once.\r\nIf you did not request a password reset, you can ignore this email.\r\n",
		from, to, now.UTC().Format(time.RFC1123Z), id, domain, html.EscapeString(code),
	)
	return []byte(plain), nil
}

func (cfg registrationMail) deliverReset(ctx context.Context, to, code string) error {
	secure := &tls.Config{ServerName: cfg.Host, MinVersion: tls.VersionTLS12}
	msg, err := passwordResetMessage(cfg.From, to, code, time.Now())
	if err != nil {
		return err
	}
	return cfg.sendMessage(ctx, to, msg, secure)
}

type passwordResets struct {
	ds    model.DataStore
	mu    sync.Mutex
	codes *ttlcache.Cache[string, *pendingCode]
	send  func(context.Context, registrationMail, string, string) error
}

func newPasswordResets(ds model.DataStore) *passwordResets {
	return &passwordResets{
		ds:    ds,
		codes: ttlcache.New(ttlcache.WithCapacity[string, *pendingCode](4096), ttlcache.WithDisableTouchOnHit[string, *pendingCode]()),
		send: func(ctx context.Context, cfg registrationMail, email, code string) error {
			return cfg.deliverReset(ctx, email, code)
		},
	}
}

func (s *passwordResets) findByEmail(ctx context.Context, email string) (*model.User, error) {
	users, err := s.ds.User().GetAll(ctx)
	if err != nil {
		return nil, err
	}
	for i := range users {
		if strings.EqualFold(strings.TrimSpace(users[i].Email), email) {
			return &users[i], nil
		}
	}
	return nil, model.ErrNotFound
}

func (s *passwordResets) handler(verify bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		cfg, mailOK := mailFileSettings()
		if !mailOK {
			http.NotFound(w, r)
			return
		}
		mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if err != nil || mediaType != "application/json" {
			w.WriteHeader(http.StatusUnsupportedMediaType)
			return
		}
		var input struct {
			Email    string
			Code     string
			Password string
			Website  string
		}
		if json.NewDecoder(r.Body).Decode(&input) != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		store := adminStore()
		if store.LoadAuthPolicy(r.Context()).BotProtectionEnabled && strings.TrimSpace(input.Website) != "" {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		email := strings.ToLower(strings.TrimSpace(input.Email))
		if !validMailbox(email) {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		ctx := r.Context()
		ip := clientIP(r)
		if !verify {
			u, err := s.findByEmail(ctx, email)
			if err != nil || u == nil {
				// Return 204 even when absent to avoid revealing which addresses exist.
				w.WriteHeader(http.StatusNoContent)
				return
			}
			n, err := rand.Int(rand.Reader, big.NewInt(1000000))
			if err != nil {
				w.WriteHeader(http.StatusInternalServerError)
				return
			}
			pending := &pendingCode{code: fmt.Sprintf("%06d", n), sent: time.Now()}
			s.mu.Lock()
			if old := s.codes.Get(email); old != nil && time.Since(old.Value().sent) < time.Minute {
				s.mu.Unlock()
				w.WriteHeader(http.StatusTooManyRequests)
				return
			}
			s.codes.Set(email, pending, 10*time.Minute)
			s.mu.Unlock()
			if err := s.send(ctx, cfg, email, pending.code); err != nil {
				s.mu.Lock()
				if cur := s.codes.Get(email); cur != nil && cur.Value() == pending {
					s.codes.Delete(email)
				}
				s.mu.Unlock()
				w.WriteHeader(http.StatusBadGateway)
				return
			}
			s.mu.Lock()
			pending.remaining = 5
			s.mu.Unlock()
			_ = store.RecordAudit(ctx, u.ID, u.UserName, "auth.password.reset_requested", "user", u.ID, ip, nil)
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if utf8.RuneCountInString(input.Password) < 12 || len(input.Password) > 1024 || strings.HasPrefix(input.Password, consts.PasswordAutogenPrefix) {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		s.mu.Lock()
		item := s.codes.Get(email)
		if item == nil || item.Value().remaining <= 0 {
			s.mu.Unlock()
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		pending := item.Value()
		pending.remaining--
		match := len(input.Code) == 6 && pending.code == input.Code
		if match {
			s.codes.Delete(email)
		}
		s.mu.Unlock()
		if !match {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		u, err := s.findByEmail(ctx, email)
		if err != nil || u == nil {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		u.NewPassword = input.Password
		if err := s.ds.User().Put(ctx, u); err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		_, _, _ = store.RevokeAllUserSessions(ctx, u.ID, "")
		_ = store.RecordAudit(ctx, u.ID, u.UserName, "auth.password.reset_completed", "user", u.ID, ip, nil)
		w.WriteHeader(http.StatusNoContent)
	}
}
