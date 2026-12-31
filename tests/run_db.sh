#!/bin/bash
# Starts a throwaway PostgreSQL, loads the schema twice and runs the checks. "keep" leaves it running on /tmp:5498.
cd "$(dirname "$0")"; export PGPORT=${PGPORT:-5498}; B=$(ls -d /usr/lib/postgresql/*/bin | tail -1); D=$(mktemp -d); chown postgres "$D"
su postgres -c "$B/initdb -D $D/d -A trust >/dev/null && $B/pg_ctl -D $D/d -o \"-p $PGPORT -k /tmp\" -l $D/log -w start >/dev/null"
P="psql -h /tmp -p $PGPORT -U postgres -v ON_ERROR_STOP=1 -q"
$P -f stub_supabase.sql && $P -f ../supabase/schema.sql && $P -f ../supabase/schema.sql 2>/dev/null && $P -f ../supabase/starter_catalog.sql
R=$?; if [ "$1" = keep ]; then echo "$D"; exit $R; fi
[ $R = 0 ] && $P -o /dev/null -f schema_test.sql; R=$?; su postgres -c "$B/pg_ctl -D $D/d -m fast stop >/dev/null"; rm -rf "$D"; exit $R
