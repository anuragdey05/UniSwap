#!/usr/bin/env bash
# Reads a backup and prints "schema.table<TAB>rows" for each table, sorted.
set -euo pipefail
awk '
  !copying && /^COPY .* FROM stdin;$/ { name = $2; gsub(/"/, "", name); rows[name] = 0; copying = 1; next }
  copying && /^\\\.$/ { copying = 0; next }
  copying { rows[name]++ }
  END { for (name in rows) printf "%s\t%d\n", name, rows[name] }
' | LC_ALL=C sort
