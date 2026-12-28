-- +goose Up
ALTER TABLE user ADD COLUMN role TEXT NOT NULL DEFAULT 'user';
ALTER TABLE user ADD COLUMN upload_quota_bytes INTEGER;
ALTER TABLE user ADD COLUMN totp_secret TEXT NOT NULL DEFAULT '';
ALTER TABLE user ADD COLUMN totp_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE user ADD COLUMN totp_last_step INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user ADD COLUMN totp_recovery_codes TEXT NOT NULL DEFAULT '[]';

-- +goose StatementBegin
UPDATE user
SET role = CASE
    WHEN id = (
        SELECT id FROM user
        WHERE is_admin = 1
        ORDER BY created_at ASC, id ASC
        LIMIT 1
    ) THEN 'owner'
    WHEN is_admin = 1 THEN 'admin'
    ELSE 'user'
END;
-- +goose StatementEnd

CREATE TABLE user_session (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    label TEXT NOT NULL DEFAULT '',
    ip TEXT NOT NULL DEFAULT '',
    auth_method TEXT NOT NULL DEFAULT 'password',
    created_at DATETIME NOT NULL,
    last_seen_at DATETIME NOT NULL,
    expires_at DATETIME NOT NULL,
    revoked_at DATETIME
);
CREATE INDEX user_session_user ON user_session(user_id, revoked_at, expires_at);

CREATE TABLE admin_audit_log (
    id TEXT PRIMARY KEY NOT NULL,
    actor_id TEXT NOT NULL DEFAULT '',
    actor_username TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT '',
    target_id TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '{}',
    ip TEXT NOT NULL DEFAULT '',
    created_at DATETIME NOT NULL
);
CREATE INDEX admin_audit_created ON admin_audit_log(created_at DESC);
CREATE INDEX admin_audit_action ON admin_audit_log(action, created_at DESC);
CREATE INDEX admin_audit_actor ON admin_audit_log(actor_id, created_at DESC);

-- +goose Down
DROP TABLE admin_audit_log;
DROP TABLE user_session;
ALTER TABLE user DROP COLUMN totp_recovery_codes;
ALTER TABLE user DROP COLUMN totp_last_step;
ALTER TABLE user DROP COLUMN totp_enabled;
ALTER TABLE user DROP COLUMN totp_secret;
ALTER TABLE user DROP COLUMN upload_quota_bytes;
ALTER TABLE user DROP COLUMN role;
