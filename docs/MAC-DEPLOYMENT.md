# Ocarine on macOS at ocarine.xyz

Run from the checkout root with Docker Desktop, Compose 2.24.4+ and Python 3. Use only the explicit Compose files below. The portable `compose.yaml` starts a separate installation.

## Local installation

The local image `ocarine-local:1.0.2` includes QR enrollment and session continuation after 2FA setup. Rebuild from the release checkout with `docker build --build-arg GIT_SHA="$(git rev-parse --short HEAD)" --build-arg GIT_TAG=v1.0.2 -t ocarine-local:1.0.2 .`. The external volume `ocarine_mac_v1` contains a migrated offline copy of `ocarine_data`. The old container must stay stopped. A SHA-256 checked backup of the stopped volume is in `data/mac-backups/`. It contains credentials and no audio. Protect it and make a separate encrypted off-device backup of the data and library before publishing.

`data/mac.env` specifies the absolute music mount as `OCARINE_MUSIC_DIR` and optionally pins the local image via `OCARINE_IMAGE`. The library is read-only. The app network is internal. Outbound mail, third-party login and external metadata are outside this first deployment. Caddy uses a separate network for certificate issuance. Do not enable header authentication. The app may group requests behind the proxy for rate limiting. Test multi-user sign-in before increasing limits.

```sh
docker compose --env-file data/mac.env -f compose.mac.yaml up -d --wait
docker compose --env-file data/mac.env -f compose.mac.yaml cp proxy:/data/caddy/pki/authorities/local/root.crt data/ocarine-local-root.crt
curl --noproxy '*' --cacert data/ocarine-local-root.crt -fsS https://localhost/ping
```

Open [local security settings](https://localhost/app/#/security) on this Mac. The local certificate uses Caddy's private CA. Compare the browser certificate against the local Caddy certificate before entering credentials. No system trust changes are required by the deployment scripts.

```sh
docker compose --env-file data/mac.env -f compose.mac.yaml exec -T proxy cat /data/caddy/certificates/local/localhost/localhost.crt | openssl x509 -noout -fingerprint -sha256
```

Sign in as the existing owner, enroll in 2FA, store the recovery codes offline and continue in the same session. Keep registration disabled. Verify the library and audio playback. Docker Desktop must be running and the Mac awake, on power, with the media folder accessible. Verify restart after login and sleep behavior separately.

## Local recovery and image selection

The Mac profile defaults to `ocarine-local:1.0.2`. An explicit `OCARINE_IMAGE` in the shell or `data/mac.env` takes precedence. Build the image first, verify recovery and keep the same image across profile changes. Check the version and revision in the startup log.

```sh
RESTORE_IMAGE=ocarine-local:1.0.2 deploy/mac/backup-check.sh
```

The check snapshots the running SQLite database into a new private directory under `data/mac-backups/`. It restores into an isolated disposable container with no network or production data mount, checks integrity, foreign keys, table counts and playlist order, then writes and verifies SHA256SUMS. Without RESTORE_IMAGE it uses the running image. Keep successful snapshots private. A missing checksum file indicates an incomplete run. Manage these manual snapshots separately.

On the next Compose deployment the app schedules daily database backups at 03:00 container time under `/data/backups` and keeps seven. The Mac must be awake and Docker running. Both types of snapshot contain sensitive data in plaintext. They exclude audio and external configuration files. Local copies cannot recover a lost Mac.

## Perimeter policy

Use the router as the first boundary. Set default deny for unsolicited WAN traffic on IPv4 and IPv6. Remove unrelated forwards to this Mac, disable automatic port mappings and WAN administration, and avoid DMZ mode. Add a single inbound TCP 443 exception to this Mac's stable global IPv6 after local verification. Preserve established replies, essential ICMPv6 and DHCP. Keep TCP 80, UDP 443, 4533, 4534, SSH and remote desktop closed. Test from another network. A LAN test cannot verify the WAN firewall.

At Netim set the apex AAAA to a non-temporary global address assigned to the serving interface. Check with `ifconfig` and `dig +short ocarine.xyz AAAA`. Recheck after router reconnects and ISP prefix changes. Update both the firewall destination and DNS if the prefix changes. No IPv4 A record is assumed. IPv4-only clients need a working public IPv4 plus a TCP 443 forward or a dual-stack front end. Remove the stale www record if unused. The configured host is only `ocarine.xyz`.

### Optional host-wide PF filter

Docker port bindings affect only this stack. Other Mac listeners can still be accessible on the LAN. The proposed filter in `deploy/mac/inbound.pf` applies to **all non-loopback interfaces**, including VPNs. It permits new TCP connections to port 443, DHCP replies and selected ICMP control messages. Outgoing connections and replies remain possible. It can interrupt AirPlay, discovery, file sharing, SSH, VPNs and remote control. Existing PF states may persist. Never apply from a remote session.

```sh
deploy/mac/render-pf.sh > data/ocarine.pf.conf
diff -u /etc/pf.conf data/ocarine.pf.conf
pfctl -nf data/ocarine.pf.conf
```

This is a dry run. Inspect active rules locally with `sudo pfctl -sr` and `sudo pfctl -s info`. Loading a main ruleset can displace dynamic system rules. If the running policy differs from the file or a VPN manages PF, have the policy owner integrate the filter. With physical console access and a known-good original ruleset, test temporarily using `sudo pfctl -f data/ocarine.pf.conf`. If PF was disabled, use `sudo pfctl -E` and retain the reference token. To revert reload `sudo pfctl -f /etc/pf.conf` and release only the reference you acquired with `sudo pfctl -X TOKEN`. Never flush all states or disable PF globally. No startup files were changed. Verify filtering after every reboot. Keep the router policy in place independently.

## Publish and roll back

The public profile defaults to eight concurrent transcodes and two per user. Override with `OCARINE_TRANSCODES` and `OCARINE_USER_TRANSCODES`. A busy server can return HTTP 429. The active PWA service worker retries same-origin audio once for Retry-After values of 1–15 seconds. Other clients handle this independently.

After publication run `sh check-external.sh` on an independent IPv6 host with curl using a copy of `deploy/mac/check-external.sh`. It bypasses proxies, checks TLS, expects 200 on /ping and /app/ and 404 on the admin overview and user list. Exit 0 means all checks passed. It sends no notifications and requires no credentials. Check authenticated playback separately.

Both profiles use the same release image. The public proxy marks requests so the UI hides Users and Administration. The API restrictions remain enforced by Caddy.

Run `deploy/mac/check.sh` while the local profile is running. It checks Compose port mappings, Caddy syntax, local HTTPS, privileged enrollment and the DNS address. It cannot verify router rules, certificate issuance or external reachability. Review [remaining beta risks](BETA.md) and complete the perimeter checks before switching.

```sh
deploy/mac/check.sh && docker compose --env-file data/mac.env -f compose.mac.yaml -f compose.public.yaml up -d --wait
docker compose --env-file data/mac.env -f compose.mac.yaml -f compose.public.yaml logs --tail 40 proxy
```

Only Caddy publishes a host port. [Compose port overrides](https://docs.docker.com/reference/compose-file/merge/#replace-value) replace the loopback binding. [TLS-ALPN-01](https://letsencrypt.org/docs/challenge-types/#tls-alpn-01) uses TCP 443. Leave it reachable for renewal. HTTP redirects and HTTP/3 are disabled. Type the full HTTPS URL. The public proxy returns 404 for initial administrator creation, email registration, API v1 setup, the native admin, inspect, config, library, missing-files, plugin, metadata, user-library, and radio-image routes, user listing/creation/deletion, mutating transcoding and radio calls, `/debug`, `/metrics`, and admin-only Subsonic endpoints (`getUsers`, `startScan`, and internet radio station mutations). The `#/admin` UI path is a client-side hash fragment that browsers do not send to the server, so it is enforced by blocking its API endpoints. Self-service `GET/PUT /api/user/{id}` (when user editing is enabled) and regular playback/security endpoints remain governed by application permissions. Switch back to local mode for administration.

From an independent IPv6 network check `curl -6fsS https://ocarine.xyz/ping`, the certificate, sign-in, playback and denial of the admin overview. Confirm the expected deny policy in router logs. A healthy container alone does not establish HTTPS availability.

To withdraw public access close the router exception, then run the local installation command again without the public override. Verify that only 127.0.0.1:443 is published. Both profiles share the migrated library volume. Avoid running two writers or restoring old data over it. For a database rollback stop this stack, preserve newer changes and use the stopped original installation with its original volume and matching image. See [recovery](DEPLOYMENT.md).

## Public registration on the Mac

The optional third Compose file enables outbound networking for the app, mounts two private files read-only and lets Caddy forward POST requests to the registration code and verification endpoints. The only published port remains TCP 443. Anyone who confirms their email can access libraries assigned to new users. Configuring SMTP also enables password recovery. Keep both files out of Git and restrict permissions to 0600.

- Prepare [SMTP](../EMAIL_REGISTRATION.md) in `data/email-registration.json`.
- Prepare [provider credentials](../SOCIAL_LOGIN.md) in `data/social-public.json` with origin `https://ocarine.xyz`. Leave unused credentials empty. Set `allowRegistration` per provider. Register Google’s redirect URI `https://ocarine.xyz/auth/google/callback` and Apple’s return URL `https://ocarine.xyz/auth/apple/callback`.
- Recreate the app after replacing a mounted file by rename. Keep the Apple signing key off the server.

```sh
docker build --build-arg GIT_SHA="$(git rev-parse --short HEAD)" --build-arg GIT_TAG=v1.0.2 -t ocarine-local:1.0.2 .
docker compose --env-file data/mac.env -f compose.mac.yaml -f compose.public.yaml -f compose.registration.yaml up -d --wait
```

To close registration and remove the credentials and outbound network from the containers, run the two-file public deployment command above without the registration override. Existing users and database bindings persist. Social login and password recovery will also become unavailable.
