package server

import (
	"crypto/rand"
	"crypto/rsa"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/lestrrat-go/jwx/v3/jwa"
	"github.com/lestrrat-go/jwx/v3/jwk"
	"github.com/lestrrat-go/jwx/v3/jwt"
	"github.com/navidrome/navidrome/conf"
	"github.com/navidrome/navidrome/core/auth"
	"github.com/navidrome/navidrome/db"
	"github.com/navidrome/navidrome/persistence"
	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

var _ = Describe("Social login", func() {
	var router chi.Router
	configure := func(origin, id string) {
		data := fmt.Sprintf(`{"origin":%q,"google":{"clientID":"web","clientSecret":"secret","users":{"external":%q}},"apple":{"clientID":"service","clientSecret":"secret"}}`, origin, id)
		Expect(os.WriteFile(filepath.Join(conf.Server().DataFolder.String(), "social-login.json"), []byte(data), 0600)).To(Succeed())
	}
	BeforeEach(func() {
		dir := GinkgoT().TempDir()
		conf.Update(func(c *conf.Options) { c.DataFolder = conf.NewDir(dir); c.BasePath = "/music" })
		router = chi.NewRouter()
		router.Get("/{provider}/start", startSocialLogin)
		router.Get("/{provider}/callback", socialCallback)
		router.Post("/{provider}/callback", socialCallback)
		configure("https://music.example.org", "")
	})
	get := func(target string, cookie *http.Cookie) *httptest.ResponseRecorder {
		r := httptest.NewRequestWithContext(GinkgoT().Context(), http.MethodGet, target, nil)
		if cookie != nil {
			r.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		return w
	}
	It("binds the callback to the browser and consumes state once", func() {
		w := get("/google/start", nil)
		location, err := url.Parse(w.Header().Get("Location"))
		Expect(err).NotTo(HaveOccurred())
		q := location.Query()
		Expect(q.Get("redirect_uri")).To(Equal("https://music.example.org/music/auth/google/callback"))
		Expect(q.Get("code_challenge_method")).To(Equal("S256"))
		Expect(q.Get("nonce")).NotTo(BeEmpty())
		cookie := w.Result().Cookies()[0]
		target := "/google/callback?error=access_denied&state=" + q.Get("state")
		Expect(get(target, cookie).Code).To(Equal(303))
		Expect(get(target, cookie).Code).To(Equal(400))
		w = get("/google/start", nil)
		location, err = url.Parse(w.Header().Get("Location"))
		Expect(err).NotTo(HaveOccurred())
		Expect(get("/google/callback?state="+location.Query().Get("state"), cookie).Code).To(Equal(400))
	})
	It("restricts Apple to HTTPS and leaves Google available on loopback", func() {
		Expect(get("/apple/start", nil).Header().Get("Location")).To(HavePrefix("https://appleid.apple.com/auth/authorize?"))
		configure("http://127.0.0.1:4533", "")
		Expect(get("/apple/start", nil).Code).To(Equal(404))
		Expect(get("/google/start", nil).Code).To(Equal(302))
	})
	DescribeTable("validates the signed identity against issuer, audience and nonce", func(provider string) {
		key, err := rsa.GenerateKey(rand.Reader, 2048)
		Expect(err).NotTo(HaveOccurred())
		k, err := jwk.Import(key)
		Expect(err).NotTo(HaveOccurred())
		Expect(k.Set(jwk.KeyIDKey, "key")).To(Succeed())
		Expect(k.Set(jwk.AlgorithmKey, jwa.RS256())).To(Succeed())
		pub, err := jwk.PublicKeyOf(k)
		Expect(err).NotTo(HaveOccurred())
		keys := jwk.NewSet()
		Expect(keys.AddKey(pub)).To(Succeed())
		p := readSocialConfig(GinkgoT().Context()).providers()[provider]
		clientID := p.ClientID
		token, err := jwt.NewBuilder().Issuer(p.issuer).Audience([]string{clientID}).Subject("external").IssuedAt(time.Now()).Expiration(time.Now().Add(time.Minute)).Claim("nonce", "bound").Claim("email", "New@Example.org").Claim("email_verified", provider == "google").Build()
		Expect(err).NotTo(HaveOccurred())
		signed, err := jwt.Sign(token, jwt.WithKey(jwa.RS256(), k))
		Expect(err).NotTo(HaveOccurred())
		sub, err := p.verify(string(signed), "bound", keys)
		Expect(err).NotTo(HaveOccurred())
		Expect(sub.subject).To(Equal("external"))
		if provider == "google" {
			Expect(sub.email).To(Equal("new@example.org"))
		} else {
			Expect(sub.email).To(BeEmpty())
		}
		_, err = p.verify(string(signed), "wrong", keys)
		Expect(err).To(HaveOccurred())
		p.ClientID = "another"
		_, err = p.verify(string(signed), "bound", keys)
		Expect(err).To(HaveOccurred())
		p.ClientID = clientID
		p.issuer = "https://wrong.example.org"
		_, err = p.verify(string(signed), "bound", keys)
		Expect(err).To(HaveOccurred())
	}, Entry("Google", "google"), Entry("Apple", "apple"))
	It("accepts an Apple form callback only with the initiating browser cookie", func() {
		data := `{"origin":"https://music.example.org","apple":{"clientID":"service","clientSecret":"secret","allowRegistration":true}}`
		Expect(os.WriteFile(filepath.Join(conf.Server().DataFolder.String(), "social-login.json"), []byte(data), 0600)).To(Succeed())
		w := get("/apple/start", nil)
		location, err := url.Parse(w.Header().Get("Location"))
		Expect(err).NotTo(HaveOccurred())
		Expect(location.Query().Get("response_mode")).To(Equal("form_post"))
		Expect(location.Query().Get("scope")).To(Equal("email"))
		cookie := w.Result().Cookies()[0]
		Expect(cookie.SameSite).To(Equal(http.SameSiteNoneMode))
		req := httptest.NewRequestWithContext(GinkgoT().Context(), http.MethodPost, "/apple/callback", strings.NewReader("error=access_denied&state="+location.Query().Get("state")))
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		req.AddCookie(cookie)
		response := httptest.NewRecorder()
		router.ServeHTTP(response, req)
		Expect(response.Code).To(Equal(303))
		Expect(response.Header().Get("Location")).To(Equal("https://music.example.org/music/app/"))
	})
	It("creates only regular accounts and binds subsequent logins to the same provider identity", func() {
		ctx := GinkgoT().Context()
		ds := persistence.New(db.Db())
		auth.Init(ctx, ds)
		result := loginResult{"google", "subject", "web", "listener@example.org"}
		_, err := result.localUser(ctx, ds, true)
		Expect(err).To(MatchError(errRegistrationConflict))
		_, err = auth.CreateFirstAdmin(ctx, ds, "owner", "password", nil)
		Expect(err).NotTo(HaveOccurred())
		Expect(result.localUser(ctx, ds, false)).To(BeEmpty())
		missing := result
		missing.email = ""
		Expect(missing.localUser(ctx, ds, true)).To(BeEmpty())
		id, err := result.localUser(ctx, ds, true)
		Expect(err).NotTo(HaveOccurred())
		u, err := ds.User().Get(ctx, id)
		Expect(err).NotTo(HaveOccurred())
		Expect(u.IsAdmin).To(BeFalse())
		Expect(u.Email).To(Equal("listener@example.org"))
		Expect(missing.localUser(ctx, ds, false)).To(Equal(id))
		result.provider = "apple"
		_, err = result.localUser(ctx, ds, true)
		Expect(err).To(MatchError(errRegistrationConflict))
		Expect(ds.User().CountAll(ctx)).To(Equal(int64(2)))
	})
	It("issues one local session only for an explicitly linked identity", func() {
		ctx := GinkgoT().Context()
		ds := persistence.New(db.Db())
		auth.Init(ctx, ds)
		user, err := auth.CreateFirstAdmin(ctx, ds, "owner", "password", nil)
		Expect(err).NotTo(HaveOccurred())
		consume := func() map[string]any {
			req := httptest.NewRequestWithContext(ctx, "GET", "/music/app/", nil)
			req.AddCookie(&http.Cookie{Name: "__Host-nd_result", Value: "ticket"})
			app := map[string]any{}
			socialIndex(httptest.NewRecorder(), req, ds, app)
			return app
		}
		result := loginResult{"google", "external", "web", ""}
		results.Set("ticket", result, time.Minute)
		Expect(consume()).NotTo(HaveKey("socialAuth"))
		configure("https://music.example.org", user.ID)
		results.Set("ticket", result, time.Minute)
		app := consume()
		Expect(app).To(HaveKey("socialAuth"))
		payload := app["socialAuth"].(map[string]any)
		Expect(payload["username"]).To(Equal("owner"))
		Expect(payload["token"]).NotTo(BeEmpty())
		Expect(payload).NotTo(HaveKey("subsonicToken"))
		Expect(payload["twoFactorSetupRequired"]).To(BeTrue())
		Expect(consume()).NotTo(HaveKey("socialAuth"))
	})
})
