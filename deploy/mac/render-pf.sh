#!/bin/sh
set -eu
cd "$(dirname "$0")"
test -s inbound.pf
# Keep the existing translation and Apple anchors, including any local additions.
awk '
/^anchor "com\.apple\/\*"$/ {
    while ((getline rule < "inbound.pf") > 0) print rule
    count++
}
{print}
END {if (count != 1) exit 1}
' /etc/pf.conf
