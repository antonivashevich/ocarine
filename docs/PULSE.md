# Pulse

## First session

Offer artist and genre selection. Skipping starts with accessible community favourites. Support mood, activity, genre, language and familiarity controls. Default to 70% familiar and 30% unfamiliar music. A listener can change that split.

## Playback and storage

Home offers setup on the first Pulse launch. Tune Pulse saves settings per listener in the current browser. The server stores listening events and feedback, and returns up to 100 recent events from accessible libraries. The history view lets listeners change feedback or start a stream from a track.

The player requests up to 24 tracks at a time and asks for more when three or fewer remain. Queueing a track leaves it eligible until playback starts. If both pools run out, the stream ends. Artist and album radio and Instant Mix use the same eligibility checks and play a finite selection. When the similarity service is unavailable, the player uses local metadata.

## Candidate selection

1. Restrict results to accessible, playable recordings. Apply [preference precedence](DATABASE.md), explicit artist and genre exclusions, and a per-listener rolling 24-hour repeat guard. Manual play is outside the guard.
2. Combine long-term interest (50%), the last 30 days (30%) and the current session (20%). Learn time-of-day preferences. Use anonymized community patterns when available.
3. Rank within familiar and discovery pools. Do not silently repeat a track to fill a short queue. Test empty catalogs, exhausted pools and a new user without history.

| Signal | Starting weight |
| --- | ---: |
| Like | +10 |
| More like this | +8 |
| Explicit collection save | +6 |
| Playlist addition | +5 |
| Repeat listen | +4 |
| Played more than 80% | +2 |
| Skip after halfway | -1 |
| Skip within 15 seconds | -4 |
| Less like this | -8 |

Exclude disliked tracks and reduce similar recommendations. Never count an automatic save as a second positive action. Calibrate weights using observed results. Keep explicit feedback reversible and distinguish intentional skips from playback failures.

## Modes and scheduled mixes

Pulse, Discovery, Favourites, Nostalgia, Artist Radio, Track Radio, Mix and Surprise Me share eligibility rules. A track can seed a new stream. Album pages also offer album-based radio.

- Daily mixes cover individual taste, repeated listens, morning energy, evening relaxation, focus and workouts.
- Weekly mixes cover discoveries, new releases, forgotten songs and hidden gems.
- Monthly mixes rank tracks by recorded scrobbles over the preceding 30 days.

The first request for a scheduled mode creates a personal edition. The server checks editions at local midnight and renews weekly editions on Monday and monthly editions on the first day of the month. Opening an overdue edition also refreshes it. Stored track IDs guide ordering. Library access, preferences, exclusions, queued tracks and the repeat guard are checked again on every request. Explicit taste and activity settings can override the default ordering.

## Later audio analysis

Prototype local MERT or MusicNN embeddings for sound similarity and CLAP for language queries. Compare model licenses, indexing time, memory and retrieval quality before selecting a model. Evaluate BPM, energy, emotional character, danceability, vocal presence, acoustic character and key. Store model version with vectors. Keep playback and behavioral recommendations usable while analysis is unavailable.
