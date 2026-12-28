# Infrastructure rehearsal · 0.8

Run from the repository root on an isolated development machine. Both scripts create temporary directories. Neither script upgrades the application database. Keep the original SQLite file, its matching binary and a verified backup together for rollback.

## Playback and mount recovery

Build with `make build`. Install FFmpeg on PATH and use Python 3.10+ with SQLite. Allow several GB of temporary storage and headroom for 100 parallel encoders.

```sh
python3 scripts/load_drill.py
```

The drill runs the server on loopback, waits for the migration scan, then replaces the music root with an empty directory. It requires the mount guard to fire, checks every ID and missing flag, restores the directory and scans again with an extra file. On 2026-12-28 all 1,000 tracks survived and the scanner found track 1,001. Both scans and the directory changes took 0.65 s. The CLI can exit successfully after reporting a scan error. Inspect the log and catalog as well as the exit code.

The load fixture adds 998,999 catalog-only rows and seeds 1,000 accounts including the owner. It checks native login and song listing, then releases 100 distinct Subsonic users together for each burst during a targeted scan of the 1,001 playable entries. Each requests a different path hard-linked to the same 15-second silent PCM WAV. The client reads each response to completion and validates its type and size.

### Local results on 2026-12-28

macOS arm64, 14 CPU cores, 24 GB RAM, SQLite. Latencies measure milliseconds until the first response byte of audio. Each row represents one burst.

| Mode | Errors | p50 | p95 | Max | Peak RSS MiB | CPU % | FFmpeg processes | Waiting for first byte | Cache hits |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Direct | 0/100 | 71 | 87 | 90 | 128 | 198 | 0 | 59 | 0 |
| MP3 128 kbps, cold | 0/100 | 482 | 691 | 718 | 819 | 628 | 70 | 100 | 0 |
| MP3 128 kbps, warm | 0/100 | 72 | 85 | 87 | 147 | 69 | 0 | 77 | 100 |

RSS, CPU and worker counts are sampled peaks for the server, scanner and descendants during requests. CPU uses 100% per core. The waiting count samples outstanding client requests, including network and processing time. Internal server queue depth was unavailable. Cache files grew from zero bytes to 24,120,600 bytes and stayed at that size on replay. The log confirmed all 100 warm hits.

This measures startup bursts. Sustained listening, real NAS latency, automatic reconnect, eviction, varied formats and a full scan of a million physical files remain unverified. Repeat on deployment hardware before choosing concurrency limits or claiming capacity.

## Data migration and rollback

Use an offline, trusted SQLite snapshot at schema version 20261227070000 with a user and at least two tracks. The script keeps the snapshot in memory for comparison, so use a small representative copy. Run as an unprivileged user with PostgreSQL tools on PATH, pgvector installed for that server, SQLite 3.37+ and Python with psycopg 3. Keep temporary storage and logs private.

```sh
python3 scripts/postgres_drill.py /path/to/offline-copy.db
```

The script opens the input read-only and backs it up into a private directory. It closes an uncommitted administration upgrade, checks the original rows, reapplies the SQL and checks foreign keys. A disposable PostgreSQL cluster listens only on a private Unix socket. The transfer copies ordinary tables, primary keys and single-column foreign keys. It excludes SQLite internal tables, FTS indexes and shadow tables. It compares all row values including duplicates before and after restoring a PostgreSQL dump into a second database. Finally it removes the test fixture, applies the SQLite down migration and checks all original rows and SQLite integrity.

On 2026-12-28 PostgreSQL 17.6 and pgvector 0.8.1 passed the transfer and restore checks for 42 tables, 43 foreign keys and 7,482 rows. The copy included 739 tracks and two users. Four rows came from a synthetic playlist with a repeated track because the source had no playlist entries. Ordered retrieval, vector distance, eight concurrent writers inserting 32 rows and a Unicode substring query passed. SQLite interruption and rollback checks passed.

This is a data compatibility rehearsal. It maps timestamps and structured fields to text or bytes and does not port application queries, triggers, defaults, search indexes or cascade policies. Both HTTP API checks ran on SQLite. Keep production on SQLite until a PostgreSQL adapter passes both API suites, search parity and an application-level upgrade and recovery test.
