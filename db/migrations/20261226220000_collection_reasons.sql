-- +goose Up
CREATE TABLE personal_collection_reason (
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE ON UPDATE CASCADE,
    media_file_id TEXT NOT NULL REFERENCES media_file(id) ON DELETE CASCADE ON UPDATE CASCADE,
    reason TEXT NOT NULL CHECK (reason IN ('manual', 'upload', 'song_like', 'album_like', 'artist_like')),
    source_id TEXT NOT NULL DEFAULT '',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, media_file_id, reason, source_id)
) WITHOUT ROWID;

CREATE INDEX personal_collection_reason_track ON personal_collection_reason(media_file_id);
CREATE INDEX personal_collection_reason_source ON personal_collection_reason(user_id, reason, source_id);
CREATE INDEX IF NOT EXISTS annotation_item_starred ON annotation(item_type, item_id, starred);

INSERT OR IGNORE INTO personal_collection_reason (user_id, media_file_id, reason, source_id)
SELECT user_id, media_file_id, 'manual', ''
FROM personal_collection;

-- +goose Down
DROP INDEX IF EXISTS annotation_item_starred;
DROP INDEX IF EXISTS personal_collection_reason_source;
DROP INDEX IF EXISTS personal_collection_reason_track;
DROP TABLE IF EXISTS personal_collection_reason;
