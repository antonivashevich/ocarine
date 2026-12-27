# Catalog and listener data

SQLite stores each listener’s saved tracks in `personal_collection`. Migration `20261226220000_collection_reasons.sql` preserves prior saves as manual entries in `personal_collection_reason`. Each entry identifies a user, track, reason and source. Manual saves and direct likes use an empty source ID. Album and artist likes use the corresponding catalog ID. The native API updates manual reasons and membership in a single transaction.

Migration `20261227050000_release_follows.sql` stores a unique user and artist pair in `release_follow`. Following an artist shows their accessible album-artist releases in My Library, including future additions. Following and unfollowing leave ratings, likes and saved tracks unchanged.

Migration `20261227060000_pulse.sql` stores Pulse starts in `pulse_play` with the listener, track, Unix timestamp in seconds, session and playback outcome. A conditional insert enforces the rolling 24-hour limit across devices. A listener can replace or clear the single `pulse_feedback` row for a track without changing playback history or library preferences.

Migration `20261227070000_pulse_mixes.sql` keeps the latest calendar period and up to 24 ordered track IDs per listener and requested mode in `pulse_mix`. Playback resolves these IDs against the current catalog. Removing a listener deletes their editions, history and feedback.

## Required invariants

- Track independent reasons for retention. Manual saves, uploads, direct likes, album likes and artist likes can overlap. Preserve ambiguous legacy memberships as explicit saves during migration.
- An artist like saves existing and future tracks. An album like saves its current tracks. Neither creates explicit track likes. Removing a like removes only its own reason. Remove membership only after its last reason is gone.
- Resolve the first non-neutral preference in track, album, artist order. A directly liked track overrides an artist dislike. Neutral falls through to the next level.
- A dislike hides music from generated recommendations and listener playlist views. Keep playlist entries, order and other users' state intact. Undo restores visibility. Search remains available.
- Match duplicate candidates by artist and title. Prefer the better encoding of the same recording. Send uncertain matches and version conflicts to moderation before replacement. Preserve stable identities, saves, ratings and playlist positions.

## Migration gate

Keep SQLite on a local persistent volume. Rehearse PostgreSQL and pgvector on a copy. Compare counts and relationships for users, permissions, libraries, ratings, history, playlists and memberships. Validate ordering, Unicode search, concurrent writes, both API families and restore before switching. Keep the existing database and a matching binary available for rollback. Never initiate migration from an application startup experiment.
