package persistence

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/navidrome/navidrome/conf"
	"github.com/navidrome/navidrome/consts"
	"github.com/navidrome/navidrome/db"
	. "github.com/navidrome/navidrome/db/sqlb"
	"github.com/navidrome/navidrome/model"
	"github.com/navidrome/navidrome/model/id"
	"github.com/navidrome/navidrome/utils"
	"github.com/pocketbase/dbx"
)

const (
	PropRegistrationPaused       = "admin_registration_paused"
	PropEmailRegistrationEnabled = "admin_email_registration_enabled"
	PropGoogleLoginEnabled       = "admin_google_login_enabled"
	PropAppleLoginEnabled        = "admin_apple_login_enabled"
	PropMaxSessionsPerUser       = "admin_max_sessions_per_user"
	PropBotProtectionEnabled     = "admin_bot_protection_enabled"

	DefaultMaxSessionsPerUser = 10
)

type AdminStore struct {
	sqlRepository
}

func NewAdminStore(b dbx.Builder) *AdminStore {
	s := &AdminStore{}
	s.db = b
	s.tableName = "user_session"
	return s
}

func NewAdminStoreFromDB(conn *sql.DB) *AdminStore {
	return NewAdminStore(dbx.NewFromDB(conn, db.Driver))
}

type TOTPState struct {
	Secret        string
	Enabled       bool
	LastStep      int64
	RecoveryCodes []string
}

func adminEncKey() []byte {
	return keyTo32Bytes(cmp.Or(conf.Server().PasswordEncryptionKey, consts.DefaultEncryptionKey))
}

func (s *AdminStore) GetTOTPState(ctx context.Context, userID string) (TOTPState, error) {
	var row struct {
		Secret        string `db:"totp_secret"`
		Enabled       bool   `db:"totp_enabled"`
		LastStep      int64  `db:"totp_last_step"`
		RecoveryCodes string `db:"totp_recovery_codes"`
	}
	q := Select("totp_secret", "totp_enabled", "totp_last_step", "totp_recovery_codes").
		From("user").Where(Eq{"id": userID})
	if err := s.queryOne(ctx, q, &row); err != nil {
		return TOTPState{}, err
	}
	state := TOTPState{
		Enabled:  row.Enabled,
		LastStep: row.LastStep,
	}
	if row.Secret != "" {
		plain, err := utils.Decrypt(ctx, adminEncKey(), row.Secret)
		if err != nil {
			return TOTPState{}, err
		}
		state.Secret = plain
	}
	if row.RecoveryCodes != "" {
		_ = json.Unmarshal([]byte(row.RecoveryCodes), &state.RecoveryCodes)
	}
	return state, nil
}

var ErrTOTPConflict = errors.New("2FA setup is no longer available")

func (s *AdminStore) SaveTOTPPending(ctx context.Context, userID, secret string) error {
	enc, err := utils.Encrypt(ctx, adminEncKey(), secret)
	if err != nil {
		return err
	}
	upd := Update("user").Where(Eq{"id": userID, "totp_enabled": false}).
		Set("totp_secret", enc).
		Set("totp_enabled", false).
		Set("totp_last_step", 0).
		Set("totp_recovery_codes", "[]")
	rows, err := s.executeSQL(ctx, upd)
	if err == nil && rows == 0 {
		return ErrTOTPConflict
	}
	return err
}

func (s *AdminStore) EnableTOTP(ctx context.Context, userID string, matchedStep int64, hashedRecovery []string) error {
	codesJSON, err := json.Marshal(hashedRecovery)
	if err != nil {
		return err
	}
	upd := Update("user").Where(Eq{"id": userID, "totp_enabled": false}).
		Set("totp_enabled", true).
		Set("totp_last_step", matchedStep).
		Set("totp_recovery_codes", string(codesJSON))
	rows, err := s.executeSQL(ctx, upd)
	if err == nil && rows == 0 {
		return ErrTOTPConflict
	}
	return err
}

func (s *AdminStore) DisableTOTP(ctx context.Context, userID string) error {
	return s.ResetTOTP(ctx, userID)
}

func (s *AdminStore) ResetTOTP(ctx context.Context, userID string) error {
	upd := Update("user").Where(Eq{"id": userID}).
		Set("totp_secret", "").
		Set("totp_enabled", false).
		Set("totp_last_step", 0).
		Set("totp_recovery_codes", "[]")
	_, err := s.executeSQL(ctx, upd)
	return err
}

func (s *AdminStore) ConsumeTOTPStep(ctx context.Context, userID string, step int64) (bool, error) {
	upd := Update("user").
		Where(And{Eq{"id": userID, "totp_enabled": true}, Expr("totp_last_step < ?", step)}).
		Set("totp_last_step", step)
	rows, err := s.executeSQL(ctx, upd)
	return rows > 0, err
}

func (s *AdminStore) ConsumeRecoveryCode(ctx context.Context, userID, code string) (bool, error) {
	state, err := s.GetTOTPState(ctx, userID)
	if err != nil || !state.Enabled {
		return false, err
	}
	idx := utils.MatchRecoveryCode(code, state.RecoveryCodes)
	if idx < 0 {
		return false, nil
	}
	remaining := slices.Delete(slices.Clone(state.RecoveryCodes), idx, idx+1)
	raw, err := json.Marshal(remaining)
	if err != nil {
		return false, err
	}
	previous, err := json.Marshal(state.RecoveryCodes)
	if err != nil {
		return false, err
	}
	upd := Update("user").Where(Eq{"id": userID, "totp_enabled": true, "totp_recovery_codes": string(previous)}).Set("totp_recovery_codes", string(raw))
	rows, err := s.executeSQL(ctx, upd)
	return rows > 0, err
}

func (s *AdminStore) ReplaceRecoveryCodes(ctx context.Context, userID string, hashed []string) error {
	raw, err := json.Marshal(hashed)
	if err != nil {
		return err
	}
	upd := Update("user").Where(Eq{"id": userID, "totp_enabled": true}).
		Set("totp_recovery_codes", string(raw))
	_, err = s.executeSQL(ctx, upd)
	return err
}

func (s *AdminStore) CreateSession(ctx context.Context, sess *model.UserSession) error {
	if sess.ID == "" {
		sess.ID = id.NewRandom()
	}
	now := time.Now().UTC()
	if sess.CreatedAt.IsZero() {
		sess.CreatedAt = now
	}
	if sess.LastSeenAt.IsZero() {
		sess.LastSeenAt = now
	}
	if len(sess.Label) > 160 {
		sess.Label = sess.Label[:160]
	}
	ins := Insert("user_session").Columns(
		"id", "user_id", "label", "ip", "auth_method", "created_at", "last_seen_at", "expires_at",
	).Values(
		sess.ID, sess.UserID, sess.Label, sess.IP, sess.AuthMethod, sess.CreatedAt, sess.LastSeenAt, sess.ExpiresAt,
	)
	_, err := s.executeSQL(ctx, ins)
	return err
}

func (s *AdminStore) GetSession(ctx context.Context, sessionID string) (*model.UserSession, error) {
	var sess model.UserSession
	q := Select("s.id", "s.user_id", "COALESCE(u.user_name, '') AS user_name", "s.label", "s.ip", "s.auth_method", "s.created_at", "s.last_seen_at", "s.expires_at", "s.revoked_at").
		From("user_session s").
		LeftJoin("user u ON u.id = s.user_id").
		Where(Eq{"s.id": sessionID})
	if err := s.queryOne(ctx, q, &sess); err != nil {
		return nil, err
	}
	return &sess, nil
}

func (s *AdminStore) IsSessionActive(ctx context.Context, sessionID, userID string, now time.Time) bool {
	sess, err := s.GetSession(ctx, sessionID)
	if err != nil || sess == nil {
		return false
	}
	return sess.UserID == userID && sess.RevokedAt == nil && sess.ExpiresAt.After(now)
}

func (s *AdminStore) TouchSession(ctx context.Context, sessionID string, now, expiresAt time.Time) {
	upd := Update("user_session").
		Where(And{Eq{"id": sessionID}, Expr("revoked_at IS NULL")}).
		Set("last_seen_at", now.UTC()).
		Set("expires_at", expiresAt.UTC())
	_, _ = s.executeSQL(ctx, upd)
}

func (s *AdminStore) CountActiveUserSessions(ctx context.Context, userID string, now time.Time) (int, error) {
	var row struct{ Total int }
	q := Select("COUNT(*) AS total").From("user_session").
		Where(And{
			Eq{"user_id": userID},
			Expr("revoked_at IS NULL AND expires_at > ?", now.UTC()),
		})
	err := s.queryOne(ctx, q, &row)
	return row.Total, err
}

func (s *AdminStore) CountAllActiveSessions(ctx context.Context, now time.Time) (int, error) {
	var row struct{ Total int }
	q := Select("COUNT(*) AS total").From("user_session").
		Where(Expr("revoked_at IS NULL AND expires_at > ?", now.UTC()))
	err := s.queryOne(ctx, q, &row)
	return row.Total, err
}

func (s *AdminStore) ListUserSessions(ctx context.Context, userID string, now time.Time) ([]model.UserSession, error) {
	sessions := []model.UserSession{}
	q := Select("s.id", "s.user_id", "COALESCE(u.user_name, '') AS user_name", "s.label", "s.ip", "s.auth_method", "s.created_at", "s.last_seen_at", "s.expires_at", "s.revoked_at").
		From("user_session s").
		LeftJoin("user u ON u.id = s.user_id").
		Where(And{
			Eq{"s.user_id": userID},
			Expr("s.revoked_at IS NULL AND s.expires_at > ?", now.UTC()),
		}).
		OrderBy("s.last_seen_at DESC")
	err := s.queryAll(ctx, q, &sessions)
	return sessions, err
}

func (s *AdminStore) ListAllActiveSessions(ctx context.Context, now time.Time) ([]model.UserSession, error) {
	sessions := []model.UserSession{}
	q := Select("s.id", "s.user_id", "COALESCE(u.user_name, '') AS user_name", "s.label", "s.ip", "s.auth_method", "s.created_at", "s.last_seen_at", "s.expires_at", "s.revoked_at").
		From("user_session s").
		LeftJoin("user u ON u.id = s.user_id").
		Where(Expr("s.revoked_at IS NULL AND s.expires_at > ?", now.UTC())).
		OrderBy("s.last_seen_at DESC").
		Limit(200)
	err := s.queryAll(ctx, q, &sessions)
	return sessions, err
}

func (s *AdminStore) RevokeSession(ctx context.Context, sessionID string, ownerUserID string) (bool, error) {
	now := time.Now().UTC()
	where := And{Eq{"id": sessionID}, Expr("revoked_at IS NULL")}
	if ownerUserID != "" {
		where = append(where, Eq{"user_id": ownerUserID})
	}
	upd := Update("user_session").Where(where).Set("revoked_at", now)
	rows, err := s.executeSQL(ctx, upd)
	return rows > 0, err
}

// RevokeAllUserSessions revokes every active session and bumps token_epoch so legacy tokens without a session ID also stop working.
func (s *AdminStore) RevokeAllUserSessions(ctx context.Context, userID, exceptSessionID string) (int, int64, error) {
	now := time.Now().UTC()
	where := And{Eq{"user_id": userID}, Expr("revoked_at IS NULL")}
	if exceptSessionID != "" {
		where = append(where, NotEq{"id": exceptSessionID})
	}
	revoked, err := s.executeSQL(ctx, Update("user_session").Where(where).Set("revoked_at", now))
	if err != nil {
		return 0, 0, err
	}
	var row struct {
		Epoch int `db:"token_epoch"`
	}
	upd := Update("user").Where(Eq{"id": userID}).Set("token_epoch", Expr("token_epoch + 1")).
		Suffix("RETURNING token_epoch")
	if err := s.queryOne(ctx, upd, &row); err != nil {
		return 0, revoked, err
	}
	return row.Epoch, revoked, nil
}

func scrubAuditDetails(details map[string]any) string {
	if len(details) == 0 {
		return "{}"
	}
	clean := make(map[string]any, len(details))
	for k, v := range details {
		lk := strings.ToLower(k)
		if strings.Contains(lk, "password") || strings.Contains(lk, "secret") || strings.Contains(lk, "token") || strings.Contains(lk, "code") {
			continue
		}
		clean[k] = v
	}
	raw, err := json.Marshal(clean)
	if err != nil {
		return "{}"
	}
	return string(raw)
}

func (s *AdminStore) RecordAudit(ctx context.Context, actorID, actorUsername, action, targetType, targetID, ip string, details map[string]any) error {
	ins := Insert("admin_audit_log").Columns(
		"id", "actor_id", "actor_username", "action", "target_type", "target_id", "details", "ip", "created_at",
	).Values(
		id.NewRandom(), actorID, actorUsername, action, targetType, targetID, scrubAuditDetails(details), ip, time.Now().UTC(),
	)
	_, err := s.executeSQL(ctx, ins)
	return err
}

func (s *AdminStore) ListAudit(ctx context.Context, action, actorID, targetID string, limit, offset int) ([]model.AuditEvent, int64, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	if offset < 0 {
		offset = 0
	}
	where := And{}
	if action != "" {
		where = append(where, Eq{"action": action})
	}
	if actorID != "" {
		where = append(where, Eq{"actor_id": actorID})
	}
	if targetID != "" {
		where = append(where, Eq{"target_id": targetID})
	}
	var countRow struct{ Total int64 }
	cq := Select("COUNT(*) AS total").From("admin_audit_log")
	if len(where) > 0 {
		cq = cq.Where(where)
	}
	if err := s.queryOne(ctx, cq, &countRow); err != nil {
		return nil, 0, err
	}
	events := []model.AuditEvent{}
	q := Select("id", "actor_id", "actor_username", "action", "target_type", "target_id", "details", "ip", "created_at").
		From("admin_audit_log").
		OrderBy("created_at DESC").
		Limit(uint64(limit)).
		Offset(uint64(offset))
	if len(where) > 0 {
		q = q.Where(where)
	}
	if err := s.queryAll(ctx, q, &events); err != nil {
		return nil, 0, err
	}
	return events, countRow.Total, nil
}

func (s *AdminStore) CountAudit(ctx context.Context) (int64, error) {
	var row struct{ Total int64 }
	err := s.queryOne(ctx, Select("COUNT(*) AS total").From("admin_audit_log"), &row)
	return row.Total, err
}

type StoredAuthPolicy struct {
	RegistrationPaused       bool
	EmailRegistrationEnabled bool
	GoogleEnabled            bool
	AppleEnabled             bool
	MaxSessionsPerUser       int
	BotProtectionEnabled     bool
}

func DefaultAuthPolicy() StoredAuthPolicy {
	return StoredAuthPolicy{
		EmailRegistrationEnabled: true,
		GoogleEnabled:            true,
		AppleEnabled:             true,
		MaxSessionsPerUser:       DefaultMaxSessionsPerUser,
		BotProtectionEnabled:     true,
	}
}

func boolProp(props model.PropertyRepository, ctx context.Context, key string, fallback bool) bool {
	val, err := props.Get(ctx, key)
	if err != nil {
		if errors.Is(err, model.ErrNotFound) {
			return fallback
		}
		return fallback
	}
	parsed, err := strconv.ParseBool(val)
	if err != nil {
		return fallback
	}
	return parsed
}

func (s *AdminStore) LoadAuthPolicy(ctx context.Context) StoredAuthPolicy {
	p := DefaultAuthPolicy()
	props := NewPropertyRepository(s.db)
	p.RegistrationPaused = boolProp(props, ctx, PropRegistrationPaused, false)
	p.EmailRegistrationEnabled = boolProp(props, ctx, PropEmailRegistrationEnabled, p.EmailRegistrationEnabled)
	p.GoogleEnabled = boolProp(props, ctx, PropGoogleLoginEnabled, p.GoogleEnabled)
	p.AppleEnabled = boolProp(props, ctx, PropAppleLoginEnabled, p.AppleEnabled)
	p.BotProtectionEnabled = boolProp(props, ctx, PropBotProtectionEnabled, p.BotProtectionEnabled)
	if val, err := props.Get(ctx, PropMaxSessionsPerUser); err == nil {
		if n, err := strconv.Atoi(val); err == nil && n >= 0 && n <= 100 {
			p.MaxSessionsPerUser = n
		}
	}
	return p
}

func (s *AdminStore) SaveAuthPolicy(ctx context.Context, p StoredAuthPolicy) error {
	if p.MaxSessionsPerUser < 0 || p.MaxSessionsPerUser > 100 {
		return errors.New("maxSessionsPerUser must be between 0 and 100")
	}
	props := NewPropertyRepository(s.db)
	entries := map[string]string{
		PropRegistrationPaused:       strconv.FormatBool(p.RegistrationPaused),
		PropEmailRegistrationEnabled: strconv.FormatBool(p.EmailRegistrationEnabled),
		PropGoogleLoginEnabled:       strconv.FormatBool(p.GoogleEnabled),
		PropAppleLoginEnabled:        strconv.FormatBool(p.AppleEnabled),
		PropMaxSessionsPerUser:       strconv.Itoa(p.MaxSessionsPerUser),
		PropBotProtectionEnabled:     strconv.FormatBool(p.BotProtectionEnabled),
	}
	for k, v := range entries {
		if err := props.Put(ctx, k, v); err != nil {
			return err
		}
	}
	return nil
}
