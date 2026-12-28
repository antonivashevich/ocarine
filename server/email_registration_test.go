package server

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"mime/quotedprintable"
	"net"
	"net/http/httptest"
	"net/mail"
	"net/textproto"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/navidrome/navidrome/conf"
	"github.com/navidrome/navidrome/core/auth"
	"github.com/navidrome/navidrome/db"
	"github.com/navidrome/navidrome/persistence"
	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

var _ = Describe("Email registration", func() {
	var s *registrations
	var code string
	var ctx context.Context
	const email = "new@example.org"
	const password = "long test password"
	post := func(verify bool, address, pin string) int {
		data, err := json.Marshal(map[string]string{"email": address, "password": password, "code": pin})
		Expect(err).NotTo(HaveOccurred())
		w := httptest.NewRecorder()
		req := httptest.NewRequestWithContext(ctx, "POST", "/", strings.NewReader(string(data)))
		req.Header.Set("Content-Type", "application/json")
		s.handler(verify)(w, req)
		return w.Code
	}
	BeforeEach(func() {
		ctx = GinkgoT().Context()
		s = newRegistrations(persistence.New(db.Db()))
		s.send = func(_ context.Context, _ registrationMail, _ string, pin string) error { code = pin; return nil }
		dir := GinkgoT().TempDir()
		conf.Update(func(c *conf.Options) { c.DataFolder = conf.NewDir(dir) })
		Expect(os.WriteFile(filepath.Join(dir, "email-registration.json"), []byte(`{"enabled":true,"host":"mail.example.org","port":587,"from":"sender@example.org"}`), 0600)).To(Succeed())
	})
	It("leaves initial administrator setup exclusive", func() {
		Expect(post(false, email, "")).To(Equal(403))
		Expect(s.create(ctx, email, password)).To(MatchError(errRegistrationConflict))
	})
	Context("after setup", func() {
		BeforeEach(func() {
			_, err := auth.CreateFirstAdmin(ctx, s.ds, "admin", password, nil)
			Expect(err).NotTo(HaveOccurred())
		})
		It("creates a regular password account only after email verification", func() {
			Expect(post(false, "New@example.org", "")).To(Equal(204))
			Expect(code).To(MatchRegexp("^[0-9]{6}$"))
			Expect(post(false, email, "")).To(Equal(429))
			Expect(post(true, "other@example.org", code)).To(Equal(401))
			Expect(post(true, email, "wrong")).To(Equal(401))
			Expect(s.ds.User().CountAll(ctx)).To(Equal(int64(1)))
			Expect(post(true, email, code)).To(Equal(201))
			u, err := validateLogin(ctx, s.ds.User(), email, password)
			Expect(err).NotTo(HaveOccurred())
			Expect(u).NotTo(BeNil())
			Expect(u.IsAdmin).To(BeFalse())
			Expect(u.Email).To(Equal(email))
			Expect(post(true, email, code)).To(Equal(401))
			Expect(post(false, email, "")).To(Equal(204))
			Expect(post(true, email, code)).To(Equal(409))
			Expect(s.ds.User().CountAll(ctx)).To(Equal(int64(2)))
		})
		It("rejects expired codes and locks the code after five failed attempts", func() {
			Expect(post(false, email, "")).To(Equal(204))
			for range 5 {
				Expect(post(true, email, "wrong")).To(Equal(401))
			}
			Expect(post(true, email, code)).To(Equal(401))
			s.codes.Set(email, &pendingCode{code: "123456", remaining: 5}, time.Nanosecond)
			Eventually(func() bool { return s.codes.Get(email) == nil }).Should(BeTrue())
			Expect(post(true, email, "123456")).To(Equal(401))
		})
		It("rejects header injection and failed mail deliveries", func() {
			Expect(post(false, "a@example.org\r\nBcc: other@example.org", "")).To(Equal(400))
			s.send = func(_ context.Context, _ registrationMail, _ string, pin string) error {
				code = pin
				return errors.New("offline")
			}
			Expect(post(false, email, "")).To(Equal(502))
			Expect(post(true, email, code)).To(Equal(401))
		})
	})
	It("sends a code to the requested mailbox after STARTTLS", func() {
		fixture := httptest.NewTLSServer(nil)
		defer fixture.Close()
		pool := x509.NewCertPool()
		pool.AddCert(fixture.Certificate())
		listener, err := (&net.ListenConfig{}).Listen(GinkgoT().Context(), "tcp", "127.0.0.1:0")
		Expect(err).NotTo(HaveOccurred())
		defer listener.Close()
		message := make(chan string, 1)
		go func() {
			defer GinkgoRecover()
			c, err := listener.Accept()
			Expect(err).NotTo(HaveOccurred())
			defer c.Close()
			Expect(c.SetDeadline(time.Now().Add(5 * time.Second))).To(Succeed())
			smtp := textproto.NewConn(c)
			reply := func(line string) { Expect(smtp.PrintfLine("%s", line)).To(Succeed()) }
			read := func(prefix string) {
				line, err := smtp.ReadLine()
				Expect(err).NotTo(HaveOccurred())
				Expect(line).To(HavePrefix(prefix))
			}
			reply("220 ready")
			read("EHLO example.org")
			reply("250-example.org")
			reply("250 STARTTLS")
			read("STARTTLS")
			reply("220 ready")
			smtp = textproto.NewConn(tls.Server(c, fixture.TLS))
			read("EHLO example.org")
			reply("250 example.org")
			read("MAIL FROM:<sender@example.org>")
			reply("250 ok")
			read(fmt.Sprintf("RCPT TO:<%s>", email))
			reply("250 ok")
			read("DATA")
			reply("354 send")
			data, err := smtp.ReadDotBytes()
			Expect(err).NotTo(HaveOccurred())
			message <- string(data)
			reply("250 accepted")
		}()
		cfg := registrationMail{Host: "127.0.0.1", Port: listener.Addr().(*net.TCPAddr).Port, From: "sender@example.org"}
		Expect(cfg.deliver(ctx, email, "012345", &tls.Config{RootCAs: pool, ServerName: cfg.Host, MinVersion: tls.VersionTLS12})).To(Succeed())

		parsed, err := mail.ReadMessage(strings.NewReader(<-message))
		Expect(err).NotTo(HaveOccurred())
		from, err := mail.ParseAddress(parsed.Header.Get("From"))
		Expect(err).NotTo(HaveOccurred())
		Expect(from.Name).To(Equal("Ocarine"))
		Expect(from.Address).To(Equal("sender@example.org"))
		Expect(parsed.Header.Get("Reply-To")).To(Equal(parsed.Header.Get("From")))
		Expect(parsed.Header.Get("Subject")).To(Equal("Your Ocarine verification code"))
		Expect(parsed.Header.Get("Message-ID")).To(MatchRegexp(`^<[0-9a-f]{24}@example\.org>$`))
		Expect(parsed.Header.Get("MIME-Version")).To(Equal("1.0"))
		Expect(parsed.Header.Get("Auto-Submitted")).To(Equal("auto-generated"))

		mediaType, params, err := mime.ParseMediaType(parsed.Header.Get("Content-Type"))
		Expect(err).NotTo(HaveOccurred())
		Expect(mediaType).To(Equal("multipart/alternative"))
		reader := multipart.NewReader(parsed.Body, params["boundary"])
		parts := map[string]string{}
		for {
			part, err := reader.NextPart()
			if errors.Is(err, io.EOF) {
				break
			}
			Expect(err).NotTo(HaveOccurred())
			partType, _, err := mime.ParseMediaType(part.Header.Get("Content-Type"))
			Expect(err).NotTo(HaveOccurred())
			body, err := io.ReadAll(quotedprintable.NewReader(part))
			Expect(err).NotTo(HaveOccurred())
			parts[partType] = string(body)
		}
		Expect(parts).To(HaveKey("text/plain"))
		Expect(parts).To(HaveKey("text/html"))
		Expect(parts["text/plain"]).To(ContainSubstring("code is 012345"))
		Expect(parts["text/html"]).To(ContainSubstring("012345"))
	})
})
