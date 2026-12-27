-- +goose Up
CREATE TABLE pulse_mix (
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    mode TEXT NOT NULL,
    period INTEGER NOT NULL,
    tracks TEXT NOT NULL,
    PRIMARY KEY (user_id, mode)
) WITHOUT ROWID;

-- +goose Down
DROP TABLE pulse_mix;
