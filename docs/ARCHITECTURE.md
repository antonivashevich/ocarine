# Ocarine architecture

## Baseline at c98476c0

The Go server serves an embedded Vite client. The React 17 client still uses React Admin, Material UI and Redux. Start at `ui/src/App.jsx`, `ui/src/layout/Home.jsx` and `ui/src/audioplayer/Dock.jsx`. The Pulse controls in `ui/src/pulse/` use the native endpoints in `server/nativeapi/pulse.go`. The server checks eligibility and ranks tracks in `persistence/pulse.go`.

The native API in `server/nativeapi` and the compatibility API in `server/subsonic` share model and persistence code. Trace rating changes from `ui/src/common/RatingField.jsx` through LoveButton and useToggleLove. Collection changes span `server/nativeapi/native_api.go`, `persistence/mediafile_repository.go` and the [membership table](DATABASE.md). Exercise both APIs when changing shared filters.

The [scanner](../scanner/README.md) reconciles files and missing tracks. The local storage adapter can read a mounted directory. TagLib provides metadata. FFmpeg handles transcoding. The provider interface in `core/sonic/sonic.go` delegates similarity to plugins. It does not implement Pulse embeddings.

## Target boundaries

- Go owns identity, authorization, catalog, playlists, playback and recommendation eligibility. Preserve Subsonic and OpenSubsonic behavior, external clients, plugins and optional Last.fm and ListenBrainz integrations.
- Migrate one UI feature at a time to React and strict TypeScript under Vite. Introduce Tailwind, Radix UI, Motion, Three.js, Zustand, TanStack Query, Web Audio and Lucide where the corresponding feature requires them.
- [Pulse](PULSE.md) begins with behavioral ranking. Later, a local Python/FastAPI worker uses PyTorch with Redis and Celery for background analysis. It may run on a separate machine. Playback must survive worker downtime.
- PostgreSQL with pgvector is the target after a verified [migration](DATABASE.md). Audio lives on a NAS. Keep transactional data separate from network shares.
- Compose is the deployment entry point. Its [current configuration](DEPLOYMENT.md) starts only the core application. Hardware sizing and model selection remain open.

## Verification

Target one million tracks, 1,000 accounts and 100 concurrent listeners. Test direct play and transcoding separately under scan load. Track startup latency, errors, resource use and queue depth. Verify recovery after a mount outage and an interrupted upgrade. No capacity claim applies before these measurements.

See [the architecture decision](adr/0001-incremental-fork.md) and [release plan](ROADMAP.md).
