# Local Compose deployment

For the dedicated Mac installation at `ocarine.xyz`, use the [HTTPS deployment guide](MAC-DEPLOYMENT.md).

## Quick start

Use Docker with Compose 2.24.4+ and a running Linux container engine. Run from the checkout root. The Dockerfile builds the web client and server and installs FFmpeg. The first build needs internet access. No host Go, Node, database or prebuilt Ocarine image is required.

The default project is now `ocarine-local`. **Existing installations** using `ocarine_data` must keep their original project name with `docker compose -p ocarine` or `COMPOSE_PROJECT_NAME=ocarine` in .env. Check for other writers and back up the original volume first. The dedicated Mac stack has its own instructions and volume.

Place music under `./music` or copy `.env.example` to `.env` and set `OCARINE_MUSIC_DIR` to an existing absolute path. Mount network shares on the host first. An empty checkout can start with an empty library. Keep private media outside the Docker build context or in the ignored music directory.

```sh
docker compose up -d --build --wait
docker compose ps
curl -fsS http://127.0.0.1:4534/ping
```

Open [Ocarine](http://127.0.0.1:4534/app/) and create the first administrator. The HTTP port is bound to loopback. Music is read-only. SQLite, cache and backups live in the project’s data volume. Set `OCARINE_REVISION` to the source revision for traceable builds. The default revision is `local`.

## Local HTTPS with Caddy

Use the following pair of files for **all** commands in this mode. When switching from HTTP, run `docker compose down` first. Both modes use the same project and data volume. Only Caddy publishes a loopback port. The application network is internal, so integrations requiring outbound access will be unavailable.

```sh
docker compose -f compose.yaml -f compose.https.yaml up -d --build --wait
mkdir -p data
docker compose -f compose.yaml -f compose.https.yaml cp proxy:/data/caddy/pki/authorities/local/root.crt data/compose-root.crt
curl --cacert data/compose-root.crt -fsS https://localhost:8443/ping
```

Open [local HTTPS](https://localhost:8443/app/). Caddy uses a private CA. The browser may show a certificate warning until you trust the verified CA locally. The commands do not change system trust. To return to HTTP run `docker compose -f compose.yaml -f compose.https.yaml down` and use the quick start. Preserve the volumes.

For updates, back up first and repeat the corresponding build and start command. To stop without removing data use `docker compose down` with the same files. Use `docker compose logs --tail 50 ocarine` for diagnostics. The Mac public and registration overrides belong only to the dedicated Mac stack.

## Operational gates

A missing directory fails the bind mount. An empty directory after a disconnected mount can still look valid. Stop the service before planned unmounts. The scanner suspends a library when its root is unreadable or unexpectedly empty and preserves unvisited folders after a directory read failure. Cache fallback and automatic reconnect are pending. Test an unexpected outage without risking the live catalog before production use.

For remote access, plan an HTTPS reverse proxy on the operator's domain and separate admin access restrictions. Verify [security controls](SECURITY.md) before exposure.

Back up the database, settings and library. Target encrypted incremental copies in separate storage with seven daily, four weekly and three monthly recovery points. Verify integrity and rehearse a restore on isolated volumes. The app schedules a SQLite backup at 03:00 container time and retains seven in /data/backups. These copies share the database volume and exclude music and external settings.

## Configuration and offline recovery

Use a stable Compose project name. The default is `ocarine-local`. Set `OCARINE_MUSIC_DIR` to an existing absolute directory and `OCARINE_PORT` to a free local port, default 4534. The service listens on 4533 inside Docker. Keep persistent application settings in `/data/navidrome.toml` and provider credentials outside the build context. See [email](../EMAIL_REGISTRATION.md) and [social login](../SOCIAL_LOGIN.md). Preserve any separately mounted secrets and the original media independently.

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
