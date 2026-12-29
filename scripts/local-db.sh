#!/bin/bash
# Brings up a local Postgres and loads every migration, from nothing.
#
# The workspace loses /tmp between sessions, so a database that was set up by
# hand once is a database that will be missing next time. Written down here
# instead: running this twice is safe and gives the same result.
set -e
export PATH=$PATH:/usr/lib/postgresql/16/bin
DB=${1:-bot}

if ! su -l pgtest -c "psql -h /tmp/pgrun -U postgres -At -c 'select 1'" >/dev/null 2>&1; then
  su -l pgtest -c 'export PATH=$PATH:/usr/lib/postgresql/16/bin; mkdir -p /tmp/pgrun
    [ -f /tmp/pgdata2/PG_VERSION ] || initdb -D /tmp/pgdata2 -U postgres --auth=trust -E UTF8 --locale=C >/dev/null
    pg_ctl -D /tmp/pgdata2 -o "-k /tmp/pgrun -h \"\"" -l /tmp/pg2.log start' >/dev/null
  sleep 3
fi

su -l pgtest -c "export PATH=\$PATH:/usr/lib/postgresql/16/bin
  dropdb -h /tmp/pgrun -U postgres $DB 2>/dev/null || true
  createdb -h /tmp/pgrun -U postgres $DB"

for f in $(ls /home/claude/kc-fleet/db/*.sql | sort); do
  su -l pgtest -c "psql -h /tmp/pgrun -U postgres -d $DB -v ON_ERROR_STOP=1 -q -f $f" >/dev/null 2>&1 \
    || echo "FAILED $(basename "$f")"
done
echo "ฐานข้อมูล $DB พร้อมแล้ว"
