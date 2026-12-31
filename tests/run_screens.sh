#!/bin/bash
# Fresh test shop + screen checks. Pictures go to the folder given (default /tmp/shots).
# Second word: which checks (e2e or offline_e2e). Set PGPORT and WEB to run both at once.
cd "$(dirname "$0")"; O=${1:-/tmp/shots}; T=${2:-e2e}; export PGPORT=${PGPORT:-5498} WEB=${WEB:-8123}; mkdir -p "$O"; P="psql -h /tmp -p $PGPORT -U postgres -qAt"
D=$(bash run_db.sh keep 2>/dev/null | tail -1); python3 server.py $WEB & S=$!; sleep 1
node $T.js "$($P -c 'select shop_code from pos.settings')" "$O"; R=$?
kill $S; su postgres -c "$(ls -d /usr/lib/postgresql/*/bin | tail -1)/pg_ctl -D $D/d -m fast stop >/dev/null"; rm -rf "$D"; exit $R
