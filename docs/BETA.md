# Ocarine 0.9 beta checks

Local rehearsal on 2026-12-28 on macOS arm64, using the working tree based on `11d0805c`. Production deployment remains a separate release decision.

## Reproduce

Run from the repository root with the project toolchain, FFmpeg and the installed UI dependencies. Use a private, standalone offline SQLite backup at version 20261227070000 with an administrator and no pending WAL. The comparison loads table contents into memory. Use a small representative backup. Keep the matching original binary and backup for recovery.

```sh
make test
make test-js
make test-i18n
make lint
make build
python3 -m venv /tmp/ocarine-beta-env
/tmp/ocarine-beta-env/bin/python -m pip install playwright==1.60.0
/tmp/ocarine-beta-env/bin/python -m playwright install chromium
/tmp/ocarine-beta-env/bin/python scripts/beta_drill.py /path/to/offline.db
python3 scripts/load_drill.py
```

Set `BETA_CHROMIUM` to use an existing Chromium executable. The recorded run used Playwright 1.60.0 and headless Chromium build 1208. The scripts use private temporary directories and loopback. Keep the input backup and any diagnostic logs private.

## Results

- The production binary ran its database initialization twice through `artwork status`. The updated copy reached 20261227170000 with one owner. All original column values matched across 11 tables including 739 tracks, users, permissions, library, annotations, playlists, collection membership and Pulse history and feedback. SQLite integrity and foreign key checks passed. The source had no playlist entries. The [infrastructure rehearsal](INFRASTRUCTURE.md) covers synthetic ordering and rollback.
- Go tests passed in 86 packages including Subsonic and its end-to-end suite. All 988 UI tests passed in 118 files. The build, Go lint, translation validation, TypeScript, changed UI file ESLint and Prettier checks passed.
- A fresh two-track library served Subsonic ping, music folders and search. A raw stream returned HTTP 206 and the requested 44 bytes matched the original WAV. Anonymous session listing returned 401, a regular user received 403 on the admin overview and a revoked session returned 401.
- Chromium logged in through the UI and played a silent WAV by pressing Enter. The audio clock advanced in 156 ms in the recorded run. Pause, resume, Play Next, navigation to the collection and switching to the queued source passed.
- axe-core initially reported seven rule violations on the English desktop Songs page. After correcting navigation semantics, checkbox and search labels, heading structure, the collection header and album link contrast, the same page had zero reported violations.
- The [load drill](INFRASTRUCTURE.md) repeated 100 concurrent starts in each mode during selective scans on a million catalog rows and 1,000 accounts. Direct, cold MP3 and cached MP3 p95 times to first byte were 88, 686 and 78 ms. All 300 requests passed, including 100 warm cache hits. Peak sampled RSS reached 991 MiB during cold transcoding. The empty-root and remount cycle took 0.68 s and preserved all existing IDs.

## Open risks before release

| Area | Remaining check |
| --- | --- |
| Upgrade | Rehearse the full Compose upgrade and clean install against the supported baseline. The CLI migration isolated database changes from server scheduling and library path updates. |
| Playback | Test third-party clients, actual audio output, representative codecs and long sessions. The browser check measures media time on silent fixtures. |
| Accessibility | Check screen readers, focus order, zoom, other pages, themes and [physical phones](MOBILE.md). Recheck the checkbox adapter on React Admin or Material UI upgrades. |
| Security | Verify live provider and email flows, privileged sign-in and HTTPS proxy configuration in staging. Local session and role checks cover a subset of access controls. |
| Capacity | Exercise a real NAS outage, sustained concurrency, cache eviction and a full physical library scan on the target host. Synthetic bursts do not establish deployment capacity. |
