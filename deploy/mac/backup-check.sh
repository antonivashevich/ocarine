#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/../.."
app=$(docker compose --env-file data/mac.env -f compose.mac.yaml ps -q app)
[ -n "$app" ] || { echo "Start the Mac application first" >&2; exit 1; }
image=$(docker inspect -f '{{.Image}}' "$app")
mkdir -p data/mac-backups
dest=$(mktemp -d "$PWD/data/mac-backups/snapshot-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
scratch=$(docker exec "$app" mktemp -d)
trap 'docker exec "$app" rm -f "$scratch/snapshot.db"; docker exec "$app" rmdir "$scratch"' EXIT
docker exec "$app" sqlite3 -readonly /data/navidrome.db ".backup $scratch/snapshot.db"
docker cp "$app:$scratch/snapshot.db" "$dest/snapshot.db"
chmod 600 "$dest/snapshot.db"
docker run --pull never --rm --network none --entrypoint sh \
    -v "$dest:/snapshot:ro" "${RESTORE_IMAGE:-$image}" -ec '
    cp /snapshot/snapshot.db /tmp/source.db
    touch /data/navidrome.db
    /app/navidrome backup restore --backup-file /tmp/source.db --force --integrity-check >/dev/null
    test "$(sqlite3 -readonly /data/navidrome.db "pragma integrity_check; pragma foreign_key_check;")" = ok
    for table in user playlist playlist_tracks media_file user_library; do
        original=$(sqlite3 -readonly /tmp/source.db "select count(*) from $table")
        restored=$(sqlite3 -readonly /data/navidrome.db "select count(*) from $table")
        test "$original" = "$restored"
    done
    for source in /tmp/source.db /data/navidrome.db; do
        sqlite3 -readonly -quote "$source" \
            "select playlist_id, id, media_file_id from playlist_tracks order by playlist_id, id" > "/tmp/$(basename "$source").tracks"
    done
    cmp /tmp/source.db.tracks /tmp/navidrome.db.tracks
    echo "Restore, playlist order and integrity checks passed"
'
(cd "$dest" && shasum -a 256 snapshot.db > SHA256SUMS && shasum -a 256 -c SHA256SUMS)
echo "$dest"
