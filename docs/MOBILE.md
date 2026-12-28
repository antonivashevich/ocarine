# Mobile acceptance checks

Run these checks against the production build from `make build`. Use a disposable account, two playable tracks, a long title and a missing cover. Serve the app over HTTPS for phone tests. Use loopback for browser automation. If a base path is configured, keep it in the launch URL and service worker scope.

## Browser checks for 0.7

| Area | Observed on the isolated build |
| --- | --- |
| Touch navigation | Chromium and WebKit with mobile profiles at 390 × 844 kept playback advancing through Home, Explore, My Library and Playlists. WebKit also opened a search result and closed the drawer after choosing Explore. |
| Player | Opened the expanded view and queue, closed both and checked 320 × 568, 844 × 390 and desktop layouts. The test library used two silent WAV files. |
| Media Session | Invoked the registered play, pause, seek-to, next and previous handlers in both engines. Checked the media element position, playback state and title. |
| Installation | Chromium reported no installability errors. Both PNG icons decoded at their declared sizes. The standalone launch URL and worker scope resolved to `/test/app/`. WebKit with an iPhone profile showed the installation instructions. |
| Updates | Served a changed worker script in Chromium. Choosing Later left it waiting while playback continued. After pausing, choosing Update Ocarine from the account menu activated the worker and reloaded the page. |
| Connectivity | Reloading without a network connection displayed the offline page. Try again restored the app after reconnecting. Offline music is outside this stage. |

## Physical devices

Record the phone model, OS version, browser version and whether the app was installed for each run. These checks are still pending.

1. In Android Chrome, use Install Ocarine in the account menu when offered or use the browser installation menu. In iPhone Safari, use Share and Add to Home Screen. Launch from the home screen and verify the icon, standalone display, account and server path.
2. Rotate the phone, use search with the keyboard open, and check that the camera cutout, home indicator and browser bars leave the controls reachable. Open and reorder the queue. Confirm that tapping a rating leaves playback unchanged.
3. Start playback, lock the screen and exercise each available system transport control. Verify the track, artist, artwork and position after unlocking. Check pause and resume with a headset. Record unavailable OS controls separately.
4. While the installed app is open, deploy a second build on the same origin. Bring the app to the foreground after an hour or reload it to check for updates. Defer the update and verify uninterrupted listening. Pause, apply the update from the account menu and verify that the queue survives the reload.
