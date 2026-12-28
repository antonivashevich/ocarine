# Local Compose deployment

For the dedicated Mac installation at `ocarine.xyz`, use the [HTTPS deployment guide](MAC-DEPLOYMENT.md).

This profile builds the checkout using the existing Dockerfile. It creates a separate data volume with a fresh SQLite database. It does not import the host installation or its authentication settings.

1. Mount the NAS with SMB or NFS on the host. Verify that the expected music is visible and Docker can read the directory.
2. Set `OCARINE_MUSIC_DIR` to its absolute path. Use an empty disposable directory for an isolated smoke test.
3. Validate and launch from the repository root.

```sh
docker compose config --quiet
docker compose up --build -d
docker compose logs --tail 50 ocarine
```

Open [local Ocarine](http://127.0.0.1:4534/app/) and initialize the administrator. Override `OCARINE_PORT` when needed. The container reads /music through a read-only bind mount. The named volume at /data persists through `docker compose down`. Avoid volume deletion on real installations.

## Operational gates

A missing directory fails the bind mount. An empty directory after a disconnected mount can still look valid. Stop the service before planned unmounts. The scanner suspends a library when its root is unreadable or unexpectedly empty and preserves unvisited folders after a directory read failure. Cache fallback and automatic reconnect are pending. Test an unexpected outage without risking the live catalog before production use.

For remote access, plan an HTTPS reverse proxy on the operator's domain and separate admin access restrictions. Verify [security controls](SECURITY.md) before exposure.

Back up the database, settings and library. Target encrypted incremental copies in separate storage with seven daily, four weekly and three monthly recovery points. Verify integrity and rehearse a restore on isolated volumes. The Compose profile does not schedule backups.

## Configuration and offline recovery

Use a stable Compose project name. The default is `ocarine`. Set `OCARINE_MUSIC_DIR` to an existing absolute directory and `OCARINE_PORT` to a free local port, default 4534. The service listens on 4533 inside Docker. Keep persistent application settings in `/data/navidrome.toml` and provider credentials outside the build context. See [email](../EMAIL_REGISTRATION.md) and [social login](../SOCIAL_LOGIN.md). Preserve any separately mounted secrets and the original media independently.

Run the [release rehearsal](RELEASE.md) first. For an existing Compose installation use its original project, Compose file and environment. Save a private archive outside the checkout while the service is stopped. The example uses the default project and assumes a single service container.

```sh
set -eu
umask 077
backup=$(mktemp -d "$HOME/ocarine-backup.XXXXXXXX")
old=$(docker inspect --format '{{.Image}}' "$(docker compose ps -q ocarine)")
docker image save -o "$backup/image.tar" "$old"
printf 'services:\n  ocarine:\n    image: "%s"\n' "$old" > "$backup/old.yaml"
docker compose stop ocarine
docker compose run --rm --no-deps -T --entrypoint tar ocarine -C /data -cf - . > "$backup/data.tar"
tar tf "$backup/data.tar" | grep -Fx './navidrome.db'
```

Retain the directory path. Protect both archives and copy them to encrypted storage. Confirm recovery before replacing the image. Build the new checkout with the same project and mount settings, then run `docker compose up -d --no-build`. Inspect logs and follow the release checklist. Avoid `down -v` on any persistent installation.

For rollback stop the candidate and keep its volume intact. Restore a trusted pre-upgrade archive to a **new project** with the matching old image. Set `backup` to the saved directory if using a new shell. Use the same music mount and a free port.

```sh
set -eu
docker compose stop ocarine
docker image load -i "$backup/image.tar"
recovery="ocarine-restore-$(date +%s)"
docker compose -p "$recovery" -f compose.yaml -f "$backup/old.yaml" \
  run --rm --no-deps -T --pull never --entrypoint tar ocarine -C /data -xf - < "$backup/data.tar"
docker compose -p "$recovery" -f compose.yaml -f "$backup/old.yaml" \
  up -d --no-build --pull never
docker compose -p "$recovery" -f compose.yaml -f "$backup/old.yaml" \
  exec -T ocarine sqlite3 -readonly /data/navidrome.db 'PRAGMA integrity_check; PRAGMA foreign_key_check;'
```

Expect only `ok`. Verify the restored data and playback before reopening access. Keep using the recovery project name and override for that volume. Changes made after the snapshot remain on the stopped candidate volume and require separate reconciliation.
