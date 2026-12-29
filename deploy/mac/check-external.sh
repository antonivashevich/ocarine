#!/bin/sh
set -eu

origin=https://ocarine.xyz
check_url() {
    code=$(curl --noproxy '*' -6 -sS --connect-timeout 5 --max-time 15 \
        -o /dev/null -w '%{http_code}' "$origin$1") || {
        echo "FAIL $1 connection or TLS" >&2
        exit 1
    }
    if [ "$code" != "$2" ]; then
        echo "FAIL $1 HTTP $code (expected $2)" >&2
        exit 1
    fi
    echo "OK $1 HTTP $code"
}

check_url /ping 200
check_url /app/ 200
check_url /api/admin/overview 404
check_url /api/user 404
