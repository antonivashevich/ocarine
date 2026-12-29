package server

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jellydator/ttlcache/v3"
	"github.com/lestrrat-go/jwx/v3/jwk"
	"github.com/lestrrat-go/jwx/v3/jwt"
	"github.com/navidrome/navidrome/conf"
	"github.com/navidrome/navidrome/model"
)

type socialProvider struct {
	ClientID                       string
	ClientSecret                   string
	Users                          map[string]string
	AllowRegistration              bool
	issuer, authorize, token, keys string
}

type socialConfig struct {
	Origin        string
	Google, Apple socialProvider
}

func readRawSocialConfig() socialConfig {
	var cfg socialConfig
	b, err := os.ReadFile(filepath.Join(conf.Server().DataFolder.String(), "social-login.json"))
	if err != nil || json.Unmarshal(b, &cfg) != nil {
		return socialConfig{}
	}
	u, err := url.Parse(cfg.Origin)
	if err != nil || u.Hostname() == "" || u.User != nil || u.Path != "" || cfg.Origin != u.Scheme+"://"+u.Host {
		return socialConfig{}
	}
	if u.Scheme != "https" {
		if u.Scheme != "http" || (u.Hostname() != "localhost" && u.Hostname() != "127.0.0.1") {
			return socialConfig{}
		}
		cfg.Apple = socialProvider{}
	}
	cfg.Google.issuer = "https://accounts.google.com"
	cfg.Google.authorize = "https://accounts.google.com/o/oauth2/v2/auth"
	cfg.Google.token = "https://oauth2.googleapis.com/token"
	cfg.Google.keys = "https://www.googleapis.com/oauth2/v3/certs"
	cfg.Apple.issuer = "https://appleid.apple.com"
	cfg.Apple.authorize = cfg.Apple.issuer + "/auth/authorize"
	cfg.Apple.token = cfg.Apple.issuer + "/auth/token"
	cfg.Apple.keys = cfg.Apple.issuer + "/auth/keys"
	return cfg
}

func readSocialConfig(ctx context.Context) socialConfig {
	cfg := readRawSocialConfig()
	policy := adminStore().LoadAuthPolicy(ctx)
	if policy.RegistrationPaused {
		cfg.Google.AllowRegistration = false
		cfg.Apple.AllowRegistration = false
	}
	if !policy.GoogleEnabled {
		cfg.Google = socialProvider{}
	}
	if !policy.AppleEnabled {
		cfg.Apple = socialProvider{}
	}
	return cfg
}

func (cfg socialConfig) providers() map[string]socialProvider {
	providers := map[string]socialProvider{}
	for name, p := range map[string]socialProvider{"google": cfg.Google, "apple": cfg.Apple} {
		if p.ClientID != "" && p.ClientSecret != "" {
			providers[name] = p
		}
	}
	return providers
}

type loginAttempt struct{ provider, browser, nonce, verifier, callback, clientID string }
type loginResult struct{ provider, subject, clientID, email string }

var attempts = ttlcache.New(ttlcache.WithCapacity[string, loginAttempt](2048))
var results = ttlcache.New(ttlcache.WithCapacity[string, loginResult](512))

func (cfg socialConfig) cookieName(name string) string {
	if strings.HasPrefix(cfg.Origin, "https://") {
		return "__Host-" + name
	}
	return name
}

func (cfg socialConfig) callback(name string) string {
	return cfg.Origin + path.Join("/", conf.Server().BasePath, "auth", name, "callback")
}

func (cfg socialConfig) setCookie(w http.ResponseWriter, name, value string, seconds int, crossSite bool) {
	cookie := &http.Cookie{Name: cfg.cookieName(name), Value: value, Path: "/",
		HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode, MaxAge: seconds}
	if crossSite {
		// Apple's form POST needs the temporary browser binding across sites.
		cookie.SameSite = http.SameSiteNoneMode
	}
	http.SetCookie(w, cookie)
}

func startSocialLogin(w http.ResponseWriter, r *http.Request) {
	cfg := readSocialConfig(r.Context())
	name := chi.URLParam(r, "provider")
	p, ok := cfg.providers()[name]
	if !ok {
		http.NotFound(w, r)
		return
	}
	callback := cfg.callback(name)
	state := rand.Text()
	a := loginAttempt{
		provider: name, browser: rand.Text(), nonce: rand.Text(),
		verifier: rand.Text() + rand.Text(), callback: callback, clientID: p.ClientID,
	}
	q := url.Values{"client_id": {p.ClientID}, "redirect_uri": {callback}, "response_type": {"code"}, "state": {state}, "nonce": {a.nonce}}
	if name == "google" {
		q.Set("scope", "openid")
		digest := sha256.Sum256([]byte(a.verifier))
		q.Set("code_challenge", base64.RawURLEncoding.EncodeToString(digest[:]))
		q.Set("code_challenge_method", "S256")
	}
	if p.AllowRegistration {
		if name == "apple" {
			q.Set("scope", "email")
			q.Set("response_mode", "form_post")
		} else {
			q.Set("scope", "openid email")
		}
	}
	attempts.Set(state, a, 5*time.Minute)
	cfg.setCookie(w, "nd_login", a.browser, 300, name == "apple" && p.AllowRegistration)
	w.Header().Set("Cache-Control", "no-store")
	http.Redirect(w, r, p.authorize+"?"+q.Encode(), http.StatusFound)
}

func (p socialProvider) verify(raw, nonce string, keys jwk.Set) (loginResult, error) {
	token, err := jwt.ParseString(raw, jwt.WithKeySet(keys), jwt.WithValidate(true))
	if err != nil {
		return loginResult{}, err
	}
	if err = jwt.Validate(token, jwt.WithIssuer(p.issuer), jwt.WithAudience(p.ClientID), jwt.WithRequiredClaim("exp"), jwt.WithRequiredClaim("iat"), jwt.WithClaimValue("nonce", nonce)); err != nil {
		return loginResult{}, err
	}
	aud, _ := token.Audience()
	sub, _ := token.Subject()
	var azp string
	if len(aud) != 1 || sub == "" || (token.Has("azp") && (token.Get("azp", &azp) != nil || azp != p.ClientID)) {
		return loginResult{}, errors.New("invalid identity")
	}
	result := loginResult{subject: sub, clientID: p.ClientID}
	var email string
	var verified any
	if token.Get("email_verified", &verified) == nil && (verified == true || verified == "true") && token.Get("email", &email) == nil && validMailbox(email) {
		result.email = strings.ToLower(email)
	}
	return result, nil
}

func (p socialProvider) exchange(ctx context.Context, a loginAttempt, code string) (loginResult, error) {
	ctx, cancel := context.WithTimeout(ctx, 12*time.Second)
	defer cancel()
	form := url.Values{"client_id": {p.ClientID}, "client_secret": {p.ClientSecret}, "code": {code}, "grant_type": {"authorization_code"}, "redirect_uri": {a.callback}}
	if a.provider == "google" {
		form.Set("code_verifier", a.verifier)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.token, strings.NewReader(form.Encode()))
	if err != nil {
		return loginResult{}, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	client := http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		return loginResult{}, err
	}
	defer res.Body.Close()
	var reply struct {
		IDToken string `json:"id_token"`
	}
	if res.StatusCode != http.StatusOK || json.NewDecoder(io.LimitReader(res.Body, 65536)).Decode(&reply) != nil || reply.IDToken == "" {
		return loginResult{}, errors.New("identity exchange failed")
	}
	keys, err := jwk.Fetch(ctx, p.keys)
	if err != nil {
		return loginResult{}, err
	}
	return p.verify(reply.IDToken, a.nonce, keys)
}

func socialCallback(w http.ResponseWriter, r *http.Request) {
	cfg := readSocialConfig(r.Context())
	name := chi.URLParam(r, "provider")
	p, ok := cfg.providers()[name]
	if !ok {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	q := r.URL.Query()
	if r.Method == http.MethodPost {
		if name != "apple" || r.ParseForm() != nil {
			http.Error(w, "Invalid callback", http.StatusBadRequest)
			return
		}
		q = r.PostForm
	}
	item, found := attempts.GetAndDelete(q.Get("state"))
	cookie, err := r.Cookie(cfg.cookieName("nd_login"))
	if !found || err != nil || item.Value().browser != cookie.Value ||
		item.Value().provider != name || item.Value().clientID != p.ClientID || item.Value().callback != cfg.callback(name) {
		http.Error(w, http.StatusText(http.StatusBadRequest), http.StatusBadRequest)
		return
	}
	cfg.setCookie(w, "nd_login", "", -1, false)
	result := loginResult{provider: name, clientID: p.ClientID}
	if q.Get("code") != "" && !q.Has("error") {
		identity, err := p.exchange(r.Context(), item.Value(), q.Get("code"))
		if err == nil {
			result.subject = identity.subject
			result.email = identity.email
		}
	}
	ticket := rand.Text()
	results.Set(ticket, result, time.Minute)
	cfg.setCookie(w, "nd_result", ticket, 60, false)
	http.Redirect(w, r, cfg.Origin+path.Join("/", conf.Server().BasePath, "app")+"/", http.StatusSeeOther)
}

func socialIndex(w http.ResponseWriter, r *http.Request, ds model.DataStore, app map[string]any) {
	cfg := readSocialConfig(r.Context())
	providers := cfg.providers()
	var names []string
	for _, name := range []string{"google", "apple"} {
		if _, ok := providers[name]; ok {
			names = append(names, name)
		}
	}
	if len(names) == 0 {
		return
	}
	app["socialProviders"] = names
	cookie, err := r.Cookie(cfg.cookieName("nd_result"))
	if err != nil {
		return
	}
	cfg.setCookie(w, "nd_result", "", -1, false)
	item, ok := results.GetAndDelete(cookie.Value)
	if !ok {
		return
	}
	result := item.Value()
	p := providers[result.provider]
	app["socialError"] = true
	if result.subject == "" || p.ClientID != result.clientID {
		return
	}
	id, mapped := p.Users[result.subject]
	if !mapped {
		id, err = result.localUser(r.Context(), ds, p.AllowRegistration)
		if err != nil {
			return
		}
	}
	if id == "" {
		_ = adminStore().RecordAudit(r.Context(), "", result.provider, "auth.social.unlinked_rejected", "provider", result.provider, clientIP(r), nil)
		app["socialSubject"] = result.subject
		return
	}
	ctx := r.Context()
	u, err := ds.User().Get(ctx, id)
	if err != nil || u == nil {
		return
	}
	user, err := ds.User().FindByUsernameWithPassword(ctx, u.UserName)
	if err != nil || user == nil || user.ID != id {
		return
	}
	// Never let social sign-in bypass an enrolled 2FA factor.
	if user.TwoFactorEnabled {
		ticket, err := createTwoFactorChallenge(user, result.provider, clientIP(r))
		if err != nil {
			return
		}
		delete(app, "socialError")
		app["socialTwoFactor"] = map[string]any{
			"challenge": ticket,
			"provider":  result.provider,
			"username":  user.UserName,
		}
		return
	}
	if err = ds.User().UpdateLastLoginAt(ctx, id); err != nil {
		return
	}
	payload, status, _ := issueSessionPayload(ctx, user, result.provider, r)
	if status != http.StatusOK {
		return
	}
	delete(app, "socialError")
	app["socialAuth"] = payload
}

// localUser binds identities to the provider and client, never to a matching mailbox.
func (result loginResult) localUser(ctx context.Context, ds model.DataStore, register bool) (string, error) {
	identity, err := json.Marshal([]string{result.provider, result.clientID, result.subject})
	if err != nil {
		return "", err
	}
	key := "social_identity_" + base64.RawURLEncoding.EncodeToString(identity)
	id, err := ds.Property().Get(ctx, key)
	if !errors.Is(err, model.ErrNotFound) {
		return id, err
	}
	if !register || result.email == "" {
		return "", nil
	}
	err = ds.WithTxImmediate(func(tx model.DataStore) error {
		existing, err := tx.Property().Get(ctx, key)
		if !errors.Is(err, model.ErrNotFound) {
			id = existing
			return err
		}
		u := &model.User{UserName: result.email, Email: result.email, Name: strings.SplitN(result.email, "@", 2)[0], NewPassword: rand.Text() + rand.Text()}
		if err := createRegisteredUser(ctx, tx, u); err != nil {
			return err
		}
		id = u.ID
		return tx.Property().Put(ctx, key, id)
	})
	return id, err
}
