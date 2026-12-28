# Ocarine 1.0 release checks

The supported rehearsal starts at the [architecture baseline](ARCHITECTURE.md) `c98476c0` with SQLite schema `20261223180000`. The candidate application is `49986605` with schema `20261227170000`. Other starting versions require their own rehearsal. Keep access on loopback.

## Repeat the isolated check

Use Docker Compose v2 or newer, Git history containing the baseline, Python 3.10+ and a clean checkout. Docker must be able to bind the host temporary directory. From the repository root run the following in a shell with error checking enabled.

```sh
set -eu
work=$(mktemp -d)
mkdir "$work/base" "$work/music"
git archive c98476c0 > "$work/base.tar"
tar xf "$work/base.tar" -C "$work/base"
docker build --build-arg GIT_SHA=c98476c0 --build-arg GIT_TAG=baseline \
  -t ocreleasecheck-base:c98476c0 "$work/base"
export OCARINE_MUSIC_DIR="$work/music"
docker compose -p ocreleasecheck config --quiet
docker compose -p ocreleasecheck build --build-arg GIT_SHA="$(git rev-parse --short=8 HEAD)" \
  --build-arg GIT_TAG=1.0-rc
python3 scripts/release_drill.py ocreleasecheck-base:c98476c0 ocreleasecheck-ocarine:latest
```

The drill uses local images, three random project names, loopback and two silent WAV fixtures. It enables startup scanning and disables external integrations and insights. It deletes only the volumes of its disposable projects. Afterward remove the temporary source directory you created and unset the music override before operating another installation.

## Evidence from 2026-12-28

Docker Desktop Engine 29.9.2 and Compose 5.6.1 on Apple Silicon passed the following checks.

| Check | Result |
| --- | --- |
| Clean installation | Empty user table, working heartbeat and embedded UI, read-only music bind, two indexed files and first owner creation. |
| Persistence | Login and both tracks survived container removal and recreation on the same volume. |
| Upgrade | Baseline data migrated on the existing volume. The administrator became owner. A legacy collection entry acquired a manual retention reason. The startup scan completed and both tracks remained available. |
| Playback and data | A two-entry playlist retained its order and IDs. A four-star rating survived. The raw Subsonic stream matched the entire source WAV. Checks passed again after restarting the candidate. |
| Recovery | A stopped baseline volume was archived, then restored into a separate empty volume and reopened using the baseline image. Login, collection, playlist, rating and audio checks passed. SQLite integrity and foreign key checks passed. |

## Operator checklist

1. Follow [deployment and recovery](DEPLOYMENT.md). Record the source revision, image ID, Compose project, mount path, port and backup location. Keep a copy of the exact old image and settings.
2. Run the [beta checks](BETA.md) and isolated rehearsal before changing a real volume. Check free disk space, the mount and backups. Pause writers and prevent client access until validation completes.
3. After the upgrade verify heartbeat, login, owner 2FA, scan completion, library counts, saved items, playlist order, ratings and playback with a known client. Check logs for migration or mount errors. Restore on any discrepancy.
4. Before external exposure resolve the remaining [beta risks](BETA.md#open-risks-before-release), including physical phones, live providers, real NAS failures, sustained load and proxy controls. The rehearsal covers local deployment. Publishing a tag, image or public service is a separate operation.
