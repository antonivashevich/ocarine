package server

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/subtle"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"math/big"
	"mime"
	"mime/multipart"
	"mime/quotedprintable"
	"net"
	"net/http"
	"net/mail"
	"net/smtp"
	"net/textproto"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/jellydator/ttlcache/v3"
	"github.com/navidrome/navidrome/conf"
	"github.com/navidrome/navidrome/consts"
	"github.com/navidrome/navidrome/db/sqlb"
	"github.com/navidrome/navidrome/model"
)

type registrationMail struct {
	Enabled  bool
	Host     string
	Port     int
	From     string
	Username string
	Password string
}

func validMailbox(s string) bool {
	addr, err := mail.ParseAddress(s)
	return err == nil && addr.Address == s && len(s) <= 254 && !strings.ContainsAny(s, "\r\n")
}

func mailFileSettings() (registrationMail, bool) {
	var cfg registrationMail
	b, err := os.ReadFile(filepath.Join(conf.Server().DataFolder.String(), "email-registration.json"))
	if err != nil || json.Unmarshal(b, &cfg) != nil {
		return registrationMail{}, false
	}
	ok := cfg.Host != "" && cfg.Port > 0 && cfg.Port <= 65535 && validMailbox(cfg.From) && (cfg.Username == "") == (cfg.Password == "")
	return cfg, ok
}

func registrationSettings(ctx context.Context) (registrationMail, bool) {
	cfg, ok := mailFileSettings()
	if !ok || !cfg.Enabled {
		return registrationMail{}, false
	}
	policy := adminStore().LoadAuthPolicy(ctx)
	if policy.RegistrationPaused || !policy.EmailRegistrationEnabled {
		return registrationMail{}, false
	}
	return cfg, true
}

func (cfg registrationMail) send(ctx context.Context, to, code string) error {
	return cfg.deliver(ctx, to, code, &tls.Config{ServerName: cfg.Host, MinVersion: tls.VersionTLS12})
}

func mailboxDomain(address string) string {
	_, domain, ok := strings.Cut(address, "@")
	if !ok {
		return ""
	}
	return strings.ToLower(strings.TrimSpace(domain))
}

func randomHex(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

func verificationMessage(from, to, code string, now time.Time) ([]byte, error) {
	id, err := randomHex(12)
	if err != nil {
		return nil, err
	}
	boundary, err := randomHex(12)
	if err != nil {
		return nil, err
	}
	domain := mailboxDomain(from)
	if domain == "" {
		return nil, errors.New("missing sender domain")
	}
	sender := (&mail.Address{Name: "Ocarine", Address: from}).String()
	recipient := (&mail.Address{Address: to}).String()
	plain := fmt.Sprintf(
		"Hello,\r\n\r\nYour Ocarine verification code is %s.\r\n\r\nEnter this code on the sign-up page to finish creating your account.\r\nThe code expires in 10 minutes and can be used once.\r\n\r\nIf you did not try to create an Ocarine account, you can safely ignore this email.\r\n",
		code,
	)
	escapedCode := html.EscapeString(code)
	markup := fmt.Sprintf(
		`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Your Ocarine verification code</title></head>`+
			`<body style="margin:0;padding:24px;background:#f5f5f7;color:#1d1d1f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">`+
			`<div style="max-width:460px;margin:0 auto;padding:28px 24px;background:#ffffff;border-radius:12px;border:1px solid #e5e5ea;">`+
			`<h1 style="margin:0 0 16px;font-size:20px;font-weight:600;color:#1d1d1f;">Ocarine</h1>`+
			`<p style="margin:0 0 16px;font-size:15px;line-height:1.5;">Use this verification code to finish creating your account:</p>`+
			`<div style="margin:0 0 18px;padding:14px 16px;text-align:center;font-size:28px;font-weight:700;letter-spacing:6px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;background:#f2f2f7;border-radius:8px;color:#1d1d1f;">%s</div>`+
			`<p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#555558;">The code expires in 10 minutes and can be used once.</p>`+
			`<p style="margin:0;font-size:13px;line-height:1.5;color:#555558;">If you did not try to create an Ocarine account, you can safely ignore this email.</p>`+
			`</div></body></html>`,
		escapedCode,
	)

	var buf bytes.Buffer
	fmt.Fprintf(&buf, "From: %s\r\n", sender)
	fmt.Fprintf(&buf, "To: %s\r\n", recipient)
	fmt.Fprintf(&buf, "Reply-To: %s\r\n", sender)
	buf.WriteString("Subject: Your Ocarine verification code\r\n")
	fmt.Fprintf(&buf, "Date: %s\r\n", now.UTC().Format(time.RFC1123Z))
	fmt.Fprintf(&buf, "Message-ID: <%s@%s>\r\n", id, domain)
	buf.WriteString("MIME-Version: 1.0\r\n")
	buf.WriteString("Auto-Submitted: auto-generated\r\n")
	fmt.Fprintf(&buf, "Content-Type: multipart/alternative; boundary=%q\r\n\r\n", boundary)

	mw := multipart.NewWriter(&buf)
	if err = mw.SetBoundary(boundary); err != nil {
		return nil, err
	}
	for _, part := range []struct{ contentType, body string }{
		{"text/plain; charset=UTF-8", plain},
		{"text/html; charset=UTF-8", markup},
	} {
		h := make(textproto.MIMEHeader)
		h.Set("Content-Type", part.contentType)
		h.Set("Content-Transfer-Encoding", "quoted-printable")
		pw, err := mw.CreatePart(h)
		if err != nil {
			return nil, err
		}
		qw := quotedprintable.NewWriter(pw)
		if _, err = qw.Write([]byte(part.body)); err != nil {
			return nil, err
		}
		if err = qw.Close(); err != nil {
			return nil, err
		}
	}
	if err = mw.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func (cfg registrationMail) deliver(ctx context.Context, to, code string, secure *tls.Config) error {
	msg, err := verificationMessage(cfg.From, to, code, time.Now())
	if err != nil {
		return err
	}
	return cfg.sendMessage(ctx, to, msg, secure)
}

func (cfg registrationMail) sendMessage(ctx context.Context, to string, msg []byte, secure *tls.Config) error {
	addr := net.JoinHostPort(cfg.Host, strconv.Itoa(cfg.Port))
	dialer := net.Dialer{Timeout: 5 * time.Second}
	conn, err := dialer.DialContext(ctx, "tcp", addr)
	if err != nil {
		return err
	}
	defer conn.Close()
	if err = conn.SetDeadline(time.Now().Add(15 * time.Second)); err != nil {
		return err
	}

	if cfg.Port == 465 {
		conn = tls.Client(conn, secure)
	}
	client, err := smtp.NewClient(conn, cfg.Host)
	if err != nil {
		return err
	}
	defer client.Close()
	if domain := mailboxDomain(cfg.From); domain != "" {
		if err = client.Hello(domain); err != nil {
			return err
		}
	}
	if cfg.Port != 465 {
		if err = client.StartTLS(secure); err != nil {
			return err
		}
	}
	if cfg.Username != "" {
		if err = client.Auth(smtp.PlainAuth("", cfg.Username, cfg.Password, cfg.Host)); err != nil {
			return err
		}
	}
	if err = client.Mail(cfg.From); err != nil {
		return err
	}
	if err = client.Rcpt(to); err != nil {
		return err
	}
	writer, err := client.Data()
	if err != nil {
		return err
	}
	if _, err = writer.Write(msg); err != nil {
		return err
	}
	return writer.Close()
}

type pendingCode struct {
	code      string
	remaining int
	sent      time.Time
}

type registrations struct {
	ds    model.DataStore
	mu    sync.Mutex
	codes *ttlcache.Cache[string, *pendingCode]
	send  func(context.Context, registrationMail, string, string) error
}

func newRegistrations(ds model.DataStore) *registrations {
	return &registrations{
		ds:    ds,
		codes: ttlcache.New(ttlcache.WithCapacity[string, *pendingCode](4096), ttlcache.WithDisableTouchOnHit[string, *pendingCode]()),
		send: func(ctx context.Context, cfg registrationMail, email, code string) error {
			return cfg.send(ctx, email, code)
		},
	}
}

func (s *registrations) issue(ctx context.Context, cfg registrationMail, email string) int {
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return http.StatusInternalServerError
	}
	pending := &pendingCode{code: fmt.Sprintf("%06d", n), sent: time.Now()}
	s.mu.Lock()
	if old := s.codes.Get(email); old != nil && time.Since(old.Value().sent) < time.Minute {
		s.mu.Unlock()
		return http.StatusTooManyRequests
	}
	s.codes.Set(email, pending, 10*time.Minute)
	s.mu.Unlock()
	err = s.send(ctx, cfg, email, pending.code)
	s.mu.Lock()
	defer s.mu.Unlock()
	if err != nil {
		if current := s.codes.Get(email); current != nil && current.Value() == pending {
			s.codes.Delete(email)
		}
		return http.StatusBadGateway
	}
	pending.remaining = 5
	return http.StatusNoContent
}

func (s *registrations) consume(email, code string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	item := s.codes.Get(email)
	if item == nil || item.Value().remaining == 0 {
		return false
	}
	pending := item.Value()
	pending.remaining--
	if subtle.ConstantTimeCompare([]byte(pending.code), []byte(code)) != 1 {
		return false
	}
	s.codes.Delete(email)
	return true
}

var errRegistrationConflict = errors.New("registration unavailable")

func (s *registrations) create(ctx context.Context, email, password string) error {
	return s.ds.WithTxImmediate(func(tx model.DataStore) error {
		return createRegisteredUser(ctx, tx, &model.User{UserName: email, Email: email, Name: strings.SplitN(email, "@", 2)[0], NewPassword: password})
	})
}

func createRegisteredUser(ctx context.Context, tx model.DataStore, user *model.User) error {
	email := user.Email
	count, err := tx.User().CountAll(ctx)
	if err != nil {
		return err
	}
	if count == 0 {
		return errRegistrationConflict
	}
	matches, err := tx.User().CountAll(ctx, model.QueryOptions{Filters: sqlb.Expr("user_name = ? COLLATE NOCASE OR email = ? COLLATE NOCASE", email, email)})
	if err != nil {
		return err
	}
	if matches != 0 {
		return errRegistrationConflict
	}
	return tx.User().Put(ctx, user)
}

func (s *registrations) handler(verify bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		cfg, enabled := registrationSettings(r.Context())
		if !enabled {
			http.NotFound(w, r)
			return
		}
		mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if err != nil || mediaType != "application/json" {
			w.WriteHeader(http.StatusUnsupportedMediaType)
			return
		}
		var input struct{ Email, Code, Password, Website string }
		if json.NewDecoder(r.Body).Decode(&input) != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if adminStore().LoadAuthPolicy(r.Context()).BotProtectionEnabled && strings.TrimSpace(input.Website) != "" {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		email := strings.ToLower(strings.TrimSpace(input.Email))
		if !validMailbox(email) {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		ctx := r.Context()
		if !verify {
			count, err := s.ds.User().CountAll(ctx)
			if err != nil || count == 0 {
				w.WriteHeader(http.StatusForbidden)
				return
			}
			w.WriteHeader(s.issue(ctx, cfg, email))
			return
		}
		if utf8.RuneCountInString(input.Password) < 12 || len(input.Password) > 1024 || strings.HasPrefix(input.Password, consts.PasswordAutogenPrefix) {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if !s.consume(email, input.Code) {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		err = s.create(ctx, email, input.Password)
		switch {
		case errors.Is(err, errRegistrationConflict):
			w.WriteHeader(http.StatusConflict)
		case err != nil:
			w.WriteHeader(http.StatusInternalServerError)
		default:
			_ = adminStore().RecordAudit(ctx, "", email, "auth.register.completed", "user", email, clientIP(r), nil)
			w.WriteHeader(http.StatusCreated)
		}
	}
}
