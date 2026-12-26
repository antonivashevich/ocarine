-- +goose Up
CREATE TABLE personal_collection (
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    media_file_id TEXT NOT NULL REFERENCES media_file(id) ON DELETE CASCADE ON UPDATE CASCADE,
    PRIMARY KEY (user_id, media_file_id)
) WITHOUT ROWID;
CREATE INDEX personal_collection_track ON personal_collection(media_file_id);

-- +goose Down
DROP TABLE personal_collection;
