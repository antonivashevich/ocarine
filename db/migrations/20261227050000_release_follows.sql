-- +goose Up
CREATE TABLE release_follow (
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE ON UPDATE CASCADE,
    artist_id TEXT NOT NULL REFERENCES artist(id) ON DELETE CASCADE ON UPDATE CASCADE,
    PRIMARY KEY (user_id, artist_id)
) WITHOUT ROWID;
CREATE INDEX release_follow_artist ON release_follow(artist_id);

-- +goose Down
DROP TABLE release_follow;
