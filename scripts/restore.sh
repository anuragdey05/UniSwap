#!/usr/bin/env bash
# Replaces ALL app data and accounts in a database with a backup, then checks every row count.
# The database must already have this repository's migrations.
# Usage: DATABASE_URL=… scripts/restore.sh BACKUP.sql.gz --replace-all-data
set -euo pipefail
: "${DATABASE_URL:?}"
backup="${1:?usage: restore.sh BACKUP.sql.gz --replace-all-data}"
[[ "${2:-}" == "--replace-all-data" ]] || { echo "This deletes the data in the target. Add --replace-all-data to go on." >&2; exit 1; }

expected="$(gzip -dc "$backup" | scripts/count-rows.sh)"
[[ -n "$expected" ]] || { echo "This is not a UniSwap backup" >&2; exit 1; }
tables="$(cut -f1 <<<"$expected" | paste -sd, -)"

# One transaction: a failed restore leaves the target as it was.
# Logs are public: VERBOSITY=sqlstate keeps rows, such as emails, out of error messages.
# The replica role stops triggers and foreign keys from acting on restored rows.
{
  echo "set session_replication_role = replica;"
  echo "truncate $tables cascade;"
  gzip -dc "$backup"
} | psql "$DATABASE_URL" --quiet --single-transaction -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate > /dev/null

actual="$(cut -f1 <<<"$expected" | while read -r table; do
  printf '%s\t%s\n' "$table" "$(psql "$DATABASE_URL" -Atc "select count(*) from $table" < /dev/null)"
done)"
[[ "$expected" == "$actual" ]] || { echo "Row counts differ in: $(comm -3 <(echo "$expected") <(echo "$actual") | cut -f1,2 | tr '\t' '\n' | grep '\.' | sort -u | paste -sd' ' -)" >&2; exit 1; }
echo "Restored and checked $(wc -l <<<"$expected") tables"
