package nativeapi

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/deluan/rest"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/jwtauth/v5"
	"github.com/navidrome/navidrome/conf"
	"github.com/navidrome/navidrome/consts"
	"github.com/navidrome/navidrome/core/auth"
	"github.com/navidrome/navidrome/db"
	"github.com/navidrome/navidrome/db/sqlb"
	"github.com/navidrome/navidrome/model"
	"github.com/navidrome/navidrome/model/request"
	"github.com/navidrome/navidrome/persistence"
	"github.com/navidrome/navidrome/scanner"
	"github.com/navidrome/navidrome/server"
)

func nativeAdminStore() *persistence.AdminStore {
	return persistence.NewAdminStoreFromDB(db.Db())
}

func requestIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil {
		return host
	}
	return r.RemoteAddr
}

func currentSessionID(r *http.Request) string {
	token, _, err := jwtauth.FromContext(r.Context())
	if err != nil || token == nil {
		return ""
	}
	return auth.ClaimsFromToken(token).SessionID
}

func (api *Router) addSecurityRoute(r chi.Router) {
	r.Route("/security", func(r chi.Router) {
		r.Get("/sessions", api.listOwnSessions)
		r.Delete("/sessions/{id}", api.revokeOwnSession)
		r.Post("/sessions/revoke-all", api.revokeAllOwnSessions)
		r.Get("/2fa", api.getTwoFactorStatus)
		r.Post("/2fa/setup", api.setupTwoFactor)
		r.Post("/2fa/enable", api.enableTwoFactor)
		r.Post("/2fa/disable", api.disableTwoFactor)
		r.Post("/2fa/recovery-codes", api.regenerateRecoveryCodes)
	})
}

func (api *Router) addAdminRoute(r chi.Router) {
	r.Route("/admin", func(r chi.Router) {
		r.Get("/overview", api.adminOverview)
		r.Get("/auth-settings", api.getAuthSettings)
		r.Put("/auth-settings", api.updateAuthSettings)
		r.Get("/audit", api.listAuditEvents)
		r.Get("/sessions", api.listAllSessions)
		r.Delete("/sessions/{id}", api.adminRevokeSession)
		r.Post("/users/{id}/reset-2fa", api.adminResetTwoFactor)
	})
}

func (api *Router) listOwnSessions(w http.ResponseWriter, r *http.Request) {
	usr, ok := request.UserFrom(r.Context())
	if !ok {
		http.Error(w, "Not authenticated", http.StatusUnauthorized)
		return
	}
	sessions, err := nativeAdminStore().ListUserSessions(r.Context(), usr.ID, time.Now().UTC())
	if err != nil {
		http.Error(w, "Failed to load sessions", http.StatusInternalServerError)
		return
	}
	current := currentSessionID(r)
	for i := range sessions {
		sessions[i].Current = current != "" && sessions[i].ID == current
	}
	_ = rest.RespondWithJSON(w, http.StatusOK, sessions)
}

func (api *Router) revokeOwnSession(w http.ResponseWriter, r *http.Request) {
	usr, ok := request.UserFrom(r.Context())
	if !ok {
		http.Error(w, "Not authenticated", http.StatusUnauthorized)
		return
	}
	id := chi.URLParam(r, "id")
	store := nativeAdminStore()
	revoked, err := store.RevokeSession(r.Context(), id, usr.ID)
	if err != nil {
		http.Error(w, "Failed to revoke session", http.StatusInternalServerError)
		return
	}
	if !revoked {
		http.NotFound(w, r)
		return
	}
	_ = store.RecordAudit(r.Context(), usr.ID, usr.UserName, "auth.session.revoked", "session", id, requestIP(r), nil)
	_ = rest.RespondWithJSON(w, http.StatusOK, map[string]any{"id": id, "revoked": true})
}

func (api *Router) revokeAllOwnSessions(w http.ResponseWriter, r *http.Request) {
	usr, ok := request.UserFrom(r.Context())
	if !ok {
		http.Error(w, "Not authenticated", http.StatusUnauthorized)
		return
	}
	var input struct {
		KeepCurrent bool `json:"keepCurrent"`
	}
	_ = json.NewDecoder(r.Body).Decode(&input)
	store := nativeAdminStore()
	except := ""
	if input.KeepCurrent {
		except = currentSessionID(r)
	}
	epoch, revoked, err := store.RevokeAllUserSessions(r.Context(), usr.ID, except)
	if err != nil {
		http.Error(w, "Failed to revoke sessions", http.StatusInternalServerError)
		return
	}
	if input.KeepCurrent && except != "" {
		request.SetTokenEpoch(r.Context(), epoch)
	}
	_ = store.RecordAudit(r.Context(), usr.ID, usr.UserName, "auth.session.revoked_all", "user", usr.ID, requestIP(r), map[string]any{
		"revokedCount": revoked,
		"keepCurrent":  input.KeepCurrent,
	})
	_ = rest.RespondWithJSON(w, http.StatusOK, map[string]any{"revokedCount": revoked})
}

func (api *Router) getTwoFactorStatus(w http.ResponseWriter, r *http.Request) {
	usr, ok := request.UserFrom(r.Context())
	if !ok {
		http.Error(w, "Not authenticated", http.StatusUnauthorized)
		return
	}
	store := nativeAdminStore()
	state, err := store.GetTOTPState(r.Context(), usr.ID)
	if err != nil {
		http.Error(w, "Failed to read 2FA status", http.StatusInternalServerError)
		return
	}
	required := model.IsAdminRole(usr.EffectiveRole())
	_ = rest.RespondWithJSON(w, http.StatusOK, map[string]any{
		"enabled":                state.Enabled,
		"required":               required,
		"setupRequired":          required && !state.Enabled,
		"recoveryCodesRemaining": len(state.RecoveryCodes),
	})
}

func (api *Router) setupTwoFactor(w http.ResponseWriter, r *http.Request) {
	usr, ok := request.UserFrom(r.Context())
	if !ok {
		http.Error(w, "Not authenticated", http.StatusUnauthorized)
		return
	}
	secret, err := auth.GenerateTOTPSecret()
	if err != nil {
		http.Error(w, "Failed to generate secret", http.StatusInternalServerError)
		return
	}
	if err := nativeAdminStore().SaveTOTPPending(r.Context(), usr.ID, secret); errors.Is(err, persistence.ErrTOTPConflict) {
		http.Error(w, "2FA already enabled", http.StatusConflict)
		return
	} else if err != nil {
		http.Error(w, "Failed to store pending secret", http.StatusInternalServerError)
		return
	}
	_ = rest.RespondWithJSON(w, http.StatusOK, map[string]any{
		"secret": secret,
		"uri":    auth.BuildTOTPURI(usr.UserName, secret),
	})
}

func (api *Router) enableTwoFactor(w http.ResponseWriter, r *http.Request) {
	usr, ok := request.UserFrom(r.Context())
	if !ok {
		http.Error(w, "Not authenticated", http.StatusUnauthorized)
		return
	}
	var input struct {
		Code string `json:"code"`
	}
	if json.NewDecoder(r.Body).Decode(&input) != nil || strings.TrimSpace(input.Code) == "" {
		_ = rest.RespondWithError(w, http.StatusBadRequest, "Verification code required")
		return
	}
	store := nativeAdminStore()
	state, err := store.GetTOTPState(r.Context(), usr.ID)
	if err != nil || state.Enabled || state.Secret == "" {
		_ = rest.RespondWithError(w, http.StatusBadRequest, "Start 2FA setup first")
		return
	}
	step, valid := auth.VerifyTOTP(state.Secret, input.Code, time.Now(), 0)
	if !valid {
		_ = rest.RespondWithError(w, http.StatusUnauthorized, "Invalid verification code")
		return
	}
	plain, hashed, err := auth.GenerateRecoveryCodes()
	if err != nil {
		http.Error(w, "Failed to generate recovery codes", http.StatusInternalServerError)
		return
	}
	payload := map[string]any{"enabled": true, "recoveryCodes": plain}
	if model.IsAdminRole(usr.EffectiveRole()) {
		account, err := api.ds.User().FindByUsernameWithPassword(r.Context(), usr.UserName)
		if err != nil || account == nil || account.ID != usr.ID || account.Password == "" {
			http.Error(w, "Failed to prepare playback", http.StatusInternalServerError)
			return
		}
		server.AddPlaybackCredentials(payload, account.Password)
	}
	if err := store.EnableTOTP(r.Context(), usr.ID, step, hashed); err != nil {
		http.Error(w, "Failed to enable 2FA", http.StatusInternalServerError)
		return
	}
	epoch, _, err := store.RevokeAllUserSessions(r.Context(), usr.ID, currentSessionID(r))
	if err != nil {
		http.Error(w, "Failed to revoke previous sessions", http.StatusInternalServerError)
		return
	}
	request.SetTokenEpoch(r.Context(), epoch)
	_ = store.RecordAudit(r.Context(), usr.ID, usr.UserName, "auth.2fa.enabled", "user", usr.ID, requestIP(r), nil)
	w.Header().Set("Cache-Control", "no-store")
	_ = rest.RespondWithJSON(w, http.StatusOK, payload)
}

func (api *Router) verifyCurrentTOTPOrRecovery(ctx context.Context, userID, code string) (bool, bool) {
	store := nativeAdminStore()
	state, err := store.GetTOTPState(ctx, userID)
	if err != nil || !state.Enabled {
		return false, false
	}
	if step, ok := auth.VerifyTOTP(state.Secret, code, time.Now(), state.LastStep); ok {
		ok, err := store.ConsumeTOTPStep(ctx, userID, step)
		return err == nil && ok, false
	}
	matched, err := store.ConsumeRecoveryCode(ctx, userID, code)
	return err == nil && matched, true
}

func (api *Router) disableTwoFactor(w http.ResponseWriter, r *http.Request) {
	usr, ok := request.UserFrom(r.Context())
	if !ok {
		http.Error(w, "Not authenticated", http.StatusUnauthorized)
		return
	}
	store := nativeAdminStore()
	if model.IsAdminRole(usr.EffectiveRole()) {
		_ = rest.RespondWithError(w, http.StatusForbidden, "Two-factor authentication is required for privileged accounts")
		return
	}
	var input struct {
		Code string `json:"code"`
	}
	if json.NewDecoder(r.Body).Decode(&input) != nil || strings.TrimSpace(input.Code) == "" {
		_ = rest.RespondWithError(w, http.StatusBadRequest, "Verification code required")
		return
	}
	valid, _ := api.verifyCurrentTOTPOrRecovery(r.Context(), usr.ID, input.Code)
	if !valid {
		_ = rest.RespondWithError(w, http.StatusUnauthorized, "Invalid verification code")
		return
	}
	if err := store.DisableTOTP(r.Context(), usr.ID); err != nil {
		http.Error(w, "Failed to disable 2FA", http.StatusInternalServerError)
		return
	}
	_ = store.RecordAudit(r.Context(), usr.ID, usr.UserName, "auth.2fa.disabled", "user", usr.ID, requestIP(r), nil)
	_ = rest.RespondWithJSON(w, http.StatusOK, map[string]any{"enabled": false})
}

func (api *Router) regenerateRecoveryCodes(w http.ResponseWriter, r *http.Request) {
	usr, ok := request.UserFrom(r.Context())
	if !ok {
		http.Error(w, "Not authenticated", http.StatusUnauthorized)
		return
	}
	var input struct {
		Code string `json:"code"`
	}
	if json.NewDecoder(r.Body).Decode(&input) != nil || strings.TrimSpace(input.Code) == "" {
		_ = rest.RespondWithError(w, http.StatusBadRequest, "Verification code required")
		return
	}
	valid, _ := api.verifyCurrentTOTPOrRecovery(r.Context(), usr.ID, input.Code)
	if !valid {
		_ = rest.RespondWithError(w, http.StatusUnauthorized, "Invalid verification code")
		return
	}
	plain, hashed, err := auth.GenerateRecoveryCodes()
	if err != nil {
		http.Error(w, "Failed to generate recovery codes", http.StatusInternalServerError)
		return
	}
	store := nativeAdminStore()
	if err := store.ReplaceRecoveryCodes(r.Context(), usr.ID, hashed); err != nil {
		http.Error(w, "Failed to update recovery codes", http.StatusInternalServerError)
		return
	}
	_ = store.RecordAudit(r.Context(), usr.ID, usr.UserName, "auth.2fa.recovery_regenerated", "user", usr.ID, requestIP(r), nil)
	_ = rest.RespondWithJSON(w, http.StatusOK, map[string]any{"recoveryCodes": plain})
}

func buildAuthSettings(ctx context.Context) model.AuthSettings {
	policy := nativeAdminStore().LoadAuthPolicy(ctx)
	settings := server.AuthProviderPresence()
	settings.RegistrationPaused = policy.RegistrationPaused
	settings.EmailRegistrationEnabled = policy.EmailRegistrationEnabled
	settings.GoogleEnabled = policy.GoogleEnabled
	settings.AppleEnabled = policy.AppleEnabled
	settings.RequirePrivileged2FA = true
	settings.MaxSessionsPerUser = policy.MaxSessionsPerUser
	settings.BotProtectionEnabled = policy.BotProtectionEnabled
	return settings
}

func (api *Router) getAuthSettings(w http.ResponseWriter, r *http.Request) {
	_ = rest.RespondWithJSON(w, http.StatusOK, buildAuthSettings(r.Context()))
}

func (api *Router) updateAuthSettings(w http.ResponseWriter, r *http.Request) {
	usr, _ := request.UserFrom(r.Context())
	var input struct {
		RegistrationPaused       *bool `json:"registrationPaused"`
		EmailRegistrationEnabled *bool `json:"emailRegistrationEnabled"`
		GoogleEnabled            *bool `json:"googleEnabled"`
		AppleEnabled             *bool `json:"appleEnabled"`
		RequirePrivileged2FA     *bool `json:"requirePrivileged2FA"`
		MaxSessionsPerUser       *int  `json:"maxSessionsPerUser"`
		BotProtectionEnabled     *bool `json:"botProtectionEnabled"`
	}
	if json.NewDecoder(r.Body).Decode(&input) != nil {
		_ = rest.RespondWithError(w, http.StatusBadRequest, "Invalid settings payload")
		return
	}
	store := nativeAdminStore()
	policy := store.LoadAuthPolicy(r.Context())
	if input.RegistrationPaused != nil {
		policy.RegistrationPaused = *input.RegistrationPaused
	}
	if input.EmailRegistrationEnabled != nil {
		policy.EmailRegistrationEnabled = *input.EmailRegistrationEnabled
	}
	if input.GoogleEnabled != nil {
		policy.GoogleEnabled = *input.GoogleEnabled
	}
	if input.AppleEnabled != nil {
		policy.AppleEnabled = *input.AppleEnabled
	}
	if input.RequirePrivileged2FA != nil && !*input.RequirePrivileged2FA {
		http.Error(w, "Privileged accounts require 2FA", http.StatusBadRequest)
		return
	}
	if input.MaxSessionsPerUser != nil {
		policy.MaxSessionsPerUser = *input.MaxSessionsPerUser
	}
	if input.BotProtectionEnabled != nil {
		policy.BotProtectionEnabled = *input.BotProtectionEnabled
	}
	if err := store.SaveAuthPolicy(r.Context(), policy); err != nil {
		_ = rest.RespondWithError(w, http.StatusBadRequest, err.Error())
		return
	}
	_ = store.RecordAudit(r.Context(), usr.ID, usr.UserName, "admin.auth_settings.updated", "settings", "auth", requestIP(r), map[string]any{
		"registrationPaused":       policy.RegistrationPaused,
		"emailRegistrationEnabled": policy.EmailRegistrationEnabled,
		"googleEnabled":            policy.GoogleEnabled,
		"appleEnabled":             policy.AppleEnabled,
		"requirePrivileged2FA":     true,
		"maxSessionsPerUser":       policy.MaxSessionsPerUser,
		"botProtectionEnabled":     policy.BotProtectionEnabled,
	})
	_ = rest.RespondWithJSON(w, http.StatusOK, buildAuthSettings(r.Context()))
}

func (api *Router) listAuditEvents(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	limit, _ := strconv.Atoi(q.Get("limit"))
	offset, _ := strconv.Atoi(q.Get("offset"))
	events, total, err := nativeAdminStore().ListAudit(r.Context(), q.Get("action"), q.Get("actorId"), q.Get("targetId"), limit, offset)
	if err != nil {
		http.Error(w, "Failed to load audit trail", http.StatusInternalServerError)
		return
	}
	_ = rest.RespondWithJSON(w, http.StatusOK, map[string]any{
		"items": events,
		"total": total,
	})
}

func (api *Router) listAllSessions(w http.ResponseWriter, r *http.Request) {
	sessions, err := nativeAdminStore().ListAllActiveSessions(r.Context(), time.Now().UTC())
	if err != nil {
		http.Error(w, "Failed to load sessions", http.StatusInternalServerError)
		return
	}
	current := currentSessionID(r)
	for i := range sessions {
		sessions[i].Current = current != "" && sessions[i].ID == current
	}
	_ = rest.RespondWithJSON(w, http.StatusOK, sessions)
}

func (api *Router) adminRevokeSession(w http.ResponseWriter, r *http.Request) {
	usr, _ := request.UserFrom(r.Context())
	id := chi.URLParam(r, "id")
	store := nativeAdminStore()
	revoked, err := store.RevokeSession(r.Context(), id, "")
	if err != nil {
		http.Error(w, "Failed to revoke session", http.StatusInternalServerError)
		return
	}
	if !revoked {
		http.NotFound(w, r)
		return
	}
	_ = store.RecordAudit(r.Context(), usr.ID, usr.UserName, "auth.session.revoked", "session", id, requestIP(r), map[string]any{
		"byAdmin": true,
	})
	_ = rest.RespondWithJSON(w, http.StatusOK, map[string]any{"id": id, "revoked": true})
}

func (api *Router) adminResetTwoFactor(w http.ResponseWriter, r *http.Request) {
	actor, _ := request.UserFrom(r.Context())
	targetID := chi.URLParam(r, "id")
	target, err := api.ds.User().Get(r.Context(), targetID)
	if errors.Is(err, model.ErrNotFound) {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		http.Error(w, "Failed to load user", http.StatusInternalServerError)
		return
	}
	if target.IsOwner() && !actor.IsOwner() {
		http.Error(w, "Only an owner can reset 2FA for an owner account", http.StatusForbidden)
		return
	}
	store := nativeAdminStore()
	if _, _, err := store.RevokeAllUserSessions(r.Context(), target.ID, ""); err != nil {
		http.Error(w, "Failed to revoke sessions", http.StatusInternalServerError)
		return
	}
	if err := store.ResetTOTP(r.Context(), target.ID); err != nil {
		http.Error(w, "Failed to reset 2FA", http.StatusInternalServerError)
		return
	}
	_ = store.RecordAudit(r.Context(), actor.ID, actor.UserName, "auth.2fa.reset_by_admin", "user", target.ID, requestIP(r), map[string]any{
		"targetUser": target.UserName,
	})
	_ = rest.RespondWithJSON(w, http.StatusOK, map[string]any{"id": target.ID, "twoFactorEnabled": false})
}

func (api *Router) adminOverview(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	store := nativeAdminStore()
	users, err := api.ds.User().GetAll(ctx)
	if err != nil {
		http.Error(w, "Failed to load users", http.StatusInternalServerError)
		return
	}
	byRole := map[string]int{
		model.RoleOwner:       0,
		model.RoleAdmin:       0,
		model.RoleModerator:   0,
		model.RoleContributor: 0,
		model.RoleUser:        0,
	}
	privileged, privileged2FA := 0, 0
	for _, u := range users {
		role := u.EffectiveRole()
		byRole[role]++
		if model.IsAdminRole(role) {
			privileged++
			if u.TwoFactorEnabled {
				privileged2FA++
			}
		}
	}
	songs, _ := api.ds.MediaFile().CountAll(ctx)
	albums, _ := api.ds.Album().CountAll(ctx)
	artists, _ := api.ds.Artist().CountAll(ctx)
	var missing int64
	if m, err := api.ds.MediaFile().CountAll(ctx, model.QueryOptions{Filters: sqlb.Eq{"missing": true}}); err == nil {
		missing = m
	}
	libs, _ := api.ds.Library().GetAll(ctx)
	health := make([]model.LibraryHealth, 0, len(libs))
	for _, lib := range libs {
		tracked, _ := api.ds.MediaFile().CountAll(ctx, model.QueryOptions{
			Filters: sqlb.And{sqlb.Eq{"library_id": lib.ID}, sqlb.Eq{"missing": false}},
		})
		health = append(health, scanner.CheckLibraryHealth(lib, int(tracked)))
	}
	activeSessions, _ := store.CountAllActiveSessions(ctx, time.Now().UTC())
	auditCount, _ := store.CountAudit(ctx)
	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)
	overview := model.AdminOverview{
		UsersByRole:       byRole,
		TotalUsers:        len(users),
		PrivilegedUsers:   privileged,
		PrivilegedWith2FA: privileged2FA,
		ActiveSessions:    activeSessions,
		AuditEvents:       auditCount,
		Songs:             songs,
		Albums:            albums,
		Artists:           artists,
		MissingSongs:      missing,
		Libraries:         health,
		Auth:              buildAuthSettings(ctx),
		GoVersion:         runtime.Version(),
		UptimeSeconds:     int64(time.Since(consts.ServerStart).Seconds()),
		Goroutines:        runtime.NumGoroutine(),
		MemoryAllocBytes:  mem.Alloc,
		MemorySysBytes:    mem.Sys,
		DiskData:          diskUsage(conf.Server().DataFolder.String()),
	}
	_ = rest.RespondWithJSON(w, http.StatusOK, overview)
}
