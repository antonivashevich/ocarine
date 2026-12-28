# Local Compose deployment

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
