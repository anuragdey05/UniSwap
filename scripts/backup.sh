#!/usr/bin/env bash
# Saves the rows the app cannot recreate: its own tables and the student accounts.
# The table definitions are the migrations in this repository.
# Usage: DATABASE_URL=… scripts/backup.sh OUTPUT.sql.gz
set -euo pipefail
: "${DATABASE_URL:?}"
out="${1:?usage: backup.sh OUTPUT.sql.gz}"

# pg_dump must be at least as new as the server, which runs Postgres 17.
docker run --rm --network host -e DATABASE_URL postgres:17-alpine sh -c '
  pg_dump "$DATABASE_URL" --data-only --no-owner --no-privileges --quote-all-identifiers \
    -t "public.*" -t "private.*" -t auth.users -t auth.identities' | gzip > "$out"

rows="$(gzip -dc "$out" | scripts/count-rows.sh)"
[[ -n "$rows" ]] || { echo "The backup contains no tables" >&2; exit 1; }
# Logs are public, so they show no row counts.
echo "Saved $(wc -l <<<"$rows") tables"
