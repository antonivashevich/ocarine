# Catalog and listener data

The baseline uses SQLite. Migration `20261223180000_personal_collection.sql` stores a unique user and track pair with cascading references. It does not record why a track was saved.

## Required invariants

- Track independent reasons for retention. Manual saves, uploads, direct likes, album likes and artist likes can overlap. Preserve ambiguous legacy memberships as explicit saves during migration.
- An artist like saves existing and future tracks. An album like saves its current tracks. Neither creates explicit track likes. Removing a like removes only its own reason. Remove membership only after its last reason is gone.
- Resolve the first non-neutral preference in track, album, artist order. A directly liked track overrides an artist dislike. Neutral falls through to the next level.
- A dislike hides music from generated recommendations and listener playlist views. Keep playlist entries, order and other users' state intact. Undo restores visibility. Search remains available.
- Match duplicate candidates by artist and title. Prefer the better encoding of the same recording. Send uncertain matches and version conflicts to moderation before replacement. Preserve stable identities, saves, ratings and playlist positions.

## Migration gate

Keep SQLite on a local persistent volume. Rehearse PostgreSQL and pgvector on a copy. Compare counts and relationships for users, permissions, libraries, ratings, history, playlists and memberships. Validate ordering, Unicode search, concurrent writes, both API families and restore before switching. Keep the existing database and a matching binary available for rollback. Never initiate migration from an application startup experiment.
