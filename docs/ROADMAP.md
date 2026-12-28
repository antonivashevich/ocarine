# Ocarine release plan

Each stage leaves the application usable. [Product](PRODUCT.md) defines scope. [Private board](https://github.com/users/antonivashevich/projects/1) tracks work. These are acceptance criteria, not claims of completion.

| Stage | Acceptance criteria |
| --- | --- |
| 0.1 Foundation | Preserve the working tree in Git, document the baseline, introduce typed palette tokens and verify the isolated Compose configuration. |
| 0.2 Interface | Ship a collapsible shell, editable Home sections and an animated Pulse sphere with a reduced-motion fallback. Test desktop and mobile layouts. |
| 0.3 Player | Preserve queue and position across navigation. Support dock, fullscreen, queue editing and quality selection. |
| 0.4 Library | Separate Explore from My Library. Cover artist and album detail, search, personal playlists, preference precedence and reversible collection membership. |
| 0.5 Pulse | Deliver optional onboarding, history, feedback and a configurable personal stream with a 24-hour repeat guard. Verify cold starts and sparse catalogs. |
| 0.6 Administration | Verify email, Google and Apple access, roles, privileged 2FA, registration controls, NAS outage handling and a restore drill. |
| 0.7 Mobile | Verify touch navigation, installation, service worker updates and supported lock-screen controls on mobile browsers. |
| [0.8 Infrastructure](INFRASTRUCTURE.md) | Rehearse database migration and rollback on a copy. Measure cache behavior, NAS failure recovery and load against the agreed targets. |
| [0.9 Beta](BETA.md) | Exercise upgrade and data preservation, Subsonic compatibility, end-to-end playback, accessibility, security and performance. Record unresolved risks. |
| [1.0 Release](RELEASE.md) | Validate a clean Compose install and an upgrade from the supported baseline. Document configuration, recovery and release checks. |

After 1.0, prioritize audio embeddings and semantic search, moderated uploads, advanced playlists, social features, Recap, offline playback, synchronized devices and native iOS and Android clients. Notifications remain deferred.
