# 0001 Develop Ocarine as an independent Navidrome fork

Accepted for the 1.0 roadmap.

The existing server, catalog and player support everyday listening. Replacing them together would couple UI delivery to a storage migration and make regressions difficult to isolate.

Retain the Go server, existing playback paths and API contracts. Deliver vertical features that run on the existing database. Introduce typed UI components incrementally. Isolate later audio analysis from streaming and verify PostgreSQL on a copy before cutover.

This requires temporary coexistence of React Admin and newer components. Each replacement must preserve saved data and client compatibility. Record future changes to these boundaries in a new decision.
