#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
local_stack() {
    docker compose --env-file data/mac.env -f compose.mac.yaml "$@"
}
public_stack() {
    docker compose --env-file data/mac.env -f compose.mac.yaml -f compose.public.yaml "$@"
}
public_stack config --format json | python3 -c '
import json, sys
services = json.load(sys.stdin)["services"]
ports = [(name, p["published"], p["target"], p["protocol"])
         for name, service in services.items() for p in service.get("ports", [])]
if ports != [("proxy", "443", 443, "tcp")]:
    sys.exit("Unexpected published ports")
'
local_stack exec -T proxy caddy version
docker run --rm --network none -v "$PWD/deploy/mac:/etc/caddy:ro" \
    "$(public_stack config --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["services"]["proxy"]["image"])')" \
    caddy validate --config /etc/caddy/Caddyfile.public --adapter caddyfile
curl --noproxy '*' --cacert data/ocarine-local-root.crt -fsS https://localhost/ping >/dev/null
ready=$(local_stack exec -T app sqlite3 -readonly /data/navidrome.db \
    "SELECT EXISTS(SELECT 1 FROM user WHERE role='owner' AND totp_enabled=1)
    AND NOT EXISTS(SELECT 1 FROM user WHERE (role IN ('owner','admin') OR is_admin=1) AND totp_enabled IS NOT 1);")
failed=0
if [ "$ready" != 1 ]; then
    echo "Enroll all privileged accounts in 2FA locally first." >&2
    failed=1
fi
if ! python3 - <<'PY'
import ipaddress
import subprocess
import sys

def records(kind):
    output = subprocess.check_output(["dig","+short","ocarine.xyz",kind],text=True)
    return {ipaddress.ip_address(line) for line in output.splitlines()}

addresses = records("AAAA")
stable = set()
for line in subprocess.check_output(["ifconfig"],text=True).splitlines():
    parts = line.split()
    if parts[:1] == ["inet6"] and not {"temporary","deprecated","tentative"}.intersection(parts):
        address = ipaddress.ip_address(parts[1].split("%")[0])
        if address.is_global:
            stable.add(address)
if not addresses or not addresses.issubset(stable):
    sys.exit("Point the apex AAAA to a non-temporary global IPv6 on this Mac.")
if records("A"):
    sys.exit("This checklist assumes IPv6-only DNS. Review IPv4 routing before publishing A records.")
PY
then
    failed=1
fi
[ "$failed" = 0 ] || exit 1
echo "Local prerequisites passed. Check the router and host firewall separately."
