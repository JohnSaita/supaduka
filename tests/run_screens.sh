#!/bin/bash
# Fresh test shop + screen checks. Pictures go to the folder given (default /tmp/shots).
cd "$(dirname "$0")"; O=${1:-/tmp/shots}; mkdir -p "$O"; P="psql -h /tmp -p 5498 -U postgres -qAt"
D=$(bash run_db.sh keep 2>/dev/null | tail -1); python3 server.py 8123 & S=$!; sleep 1
node e2e.js "$($P -c 'select shop_code from pos.settings')" "$O"; R=$?
kill $S; su postgres -c "$(ls -d /usr/lib/postgresql/*/bin | tail -1)/pg_ctl -D $D/d -m fast stop >/dev/null"; rm -rf "$D"; exit $R
