# Ocarine product specification 1.0

<!-- impeccable:product-schema 1 -->

Approved direction for the fork. [Release milestones](ROADMAP.md) separate first-release commitments from later capabilities. See the [glossary](../GLOSSARY.md), [Pulse rules](PULSE.md), [storage](DATABASE.md), [security](SECURITY.md) and [design system](DESIGN-SYSTEM.md).

## Platform

adaptive

## Positioning

A self-hosted, ad-free, lossless-first music server for a small community built as an independent fork of Navidrome. Unlike commercial streaming services, there is no monetization, the listener owns and controls a private NAS-backed catalog, and Pulse pairs continuous personal discovery with transparent listener controls while preserving (Open)Subsonic client compatibility.

## Operating Context

- Self-hosted Go server serving an embedded React/Vite client alongside (Open)Subsonic clients, deployed via Docker Compose against a read-only NAS mount and local persistent SQLite storage.
- Combines embedded file tags with optional external metadata sources (MusicBrainz, Last.fm, Cover Art Archive, Discogs, AcoustID) and optional Last.fm/ListenBrainz integrations where configured.
- Intended to serve web (desktop, mobile browser, PWA) and future native iOS and Android conventions from one product definition.

## Audience and access

Start with a small community that values rare recordings, private collections and ad-free playback. No monetization is planned. Registration is open while enabled by an administrator. A new account can listen without upload privileges. Access to the catalog depends on library permissions. The catalog resides on NAS. Moderated uploads are a later capability.

## Listening

Home centers on Pulse. Listeners can hide or reorder dynamic sections for recently played, made for you, discoveries, new releases, trending, favourite artists, forgotten favourites, listening-based picks, continue listening and recently added.

Explore shows accessible shared music. My Library contains My Collection, Favourites, artists, albums, tracks, history and downloads. Search always allows recovery of disliked music within the user's access. Start with immediate results, then support typo tolerance, transliteration, history, licensed lyrics, audio filters and natural-language queries.

Keep the player available during navigation. Offer a dock, fullscreen view, queue sidebar and visualization. Add gapless playback, crossfade, normalization, equalizer presets, sleep timer, synchronized lyrics, offline playback, synchronized sessions and remote control in stages.

| Quality | Policy |
| --- | --- |
| Auto | Adapt to connectivity by default |
| Data Saver / Normal / High / Very High | Target 64 / 128 / 256 / 320 kbps |
| Lossless | Preserve lossless source fidelity when supported |
| Original | Serve the original encoding where supported |

Keep separate preferences for Wi-Fi, metered networks and downloads. Preserve originals. Cover MP3, FLAC, WAV, AAC, M4A, ALAC, OGG Vorbis, Opus, AIFF, WMA and APE, with optional DSD/DSF. Transcode for incompatible players.

## Catalog and curation

Show artist portraits, biography, genres, top tracks, discography grouped by release type, collaborations, similar artists, listening statistics, radio, playlists and release follows. Album pages include artwork, release details, duration, interactive hearts, audio quality, credits, descriptions, related albums, radio and permitted downloads. Omit empty sections.

Combine embedded tags with MusicBrainz, Last.fm, Cover Art Archive, Discogs and AcoustID where configured and permitted. Preserve administrator corrections across rescans.

Playlists default to private. Later types include public, collaborative, smart, generated, blended and unlisted. Support reordering, covers, descriptions, folders, M3U/M3U8 exchange, matching imported track lists to local recordings, duplicate detection, suggested additions, revision recovery and pinning.

## Community and insights

Profiles can be private. Community views include users, public playlists and trends. Personal listening statistics default to private. Cover minutes, top artists, tracks and albums, genres, mood, time patterns and evolving preferences. Plan monthly summaries, yearly Ocarine Recap and opt-in comparisons with mutual consent. Defer the notification center and outbound activity alerts.

## Capabilities and Constraints

- Preserve (Open)Subsonic API routes and behavior for existing external clients.
- Add new UI strings only to `ui/src/i18n/en.json`; do not machine-translate other languages.
- Follow the incremental fork architecture ([ADR 0001](adr/0001-incremental-fork.md)): migrate UI features incrementally while keeping Go ownership of identity, authorization, catalog, playlists, playback and recommendation eligibility.
- Keep PostgreSQL/pgvector migration, audio-analysis workers, moderated uploads, advanced playlists, social comparisons, Recap, offline playback, synchronized devices and native iOS/Android clients gated per the [release plan](ROADMAP.md).
- No monetization is planned; personal statistics and profiles default to private.

## Brand Commitments

- Name: **Ocarine**.
- Default UI copy is English; follow repository localization rules for Russian support.
- Existing app icon mark lives at `ui/public/ocarine.svg` (alongside generated PNG icons in `ui/public/`).
- Existing dark-only interface direction is recorded separately in [docs/DESIGN-SYSTEM.md](DESIGN-SYSTEM.md).

## Evidence on Hand

- Canonical terminology in [GLOSSARY.md](../GLOSSARY.md).
- Product, architecture, Pulse, storage, security, deployment and roadmap documentation under `docs/`.
- Existing React/Vite client under `ui/src/`, including Pulse (`ui/src/pulse/`), shell/navigation (`ui/src/layout/`), theme tokens (`ui/src/themes/ocarine.ts`), and English strings (`ui/src/i18n/en.json`).
- No verified capacity benchmarks, public user testimonials, or production press claims exist yet; do not fabricate them.

## Accessibility & Inclusion

- Meet a WCAG 2.1 AA baseline for contrast and focus visibility.
- Support full keyboard, touch, and reduced-motion operation, including playback when motion is disabled.
- Never rely on color alone for state: pair color with icon shape, accessible names, and pressed states.
