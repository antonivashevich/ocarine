-- +goose Up
CREATE TABLE pulse_play (
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    track_id TEXT NOT NULL REFERENCES media_file(id) ON DELETE CASCADE ON UPDATE CASCADE,
    started INTEGER NOT NULL,
    session TEXT NOT NULL,
    outcome INTEGER NOT NULL DEFAULT 0 CHECK(outcome IN (-4,-1,0,2)),
    PRIMARY KEY(user_id,track_id,started)
) WITHOUT ROWID;
CREATE INDEX pulse_history ON pulse_play(user_id,started DESC);
CREATE INDEX pulse_play_track ON pulse_play(track_id);
CREATE TABLE pulse_feedback (
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    track_id TEXT NOT NULL REFERENCES media_file(id) ON DELETE CASCADE ON UPDATE CASCADE,
    weight INTEGER NOT NULL CHECK(weight IN (-8,8)),
    PRIMARY KEY(user_id,track_id)
) WITHOUT ROWID;
CREATE INDEX pulse_feedback_track ON pulse_feedback(track_id);

-- +goose Down
DROP TABLE pulse_feedback;
DROP TABLE pulse_play;
