#!/usr/bin/env bash
# Checks that a running UniSwap answers. Usage: scripts/smoke.sh BASE_URL [--with-database]
set -euo pipefail
base="${1:?usage: smoke.sh BASE_URL [--with-database]}"
base="${base%/}"

# Vercel protects every address except the live one; this secret lets automation through.
headers=()
if [[ -n "${VERCEL_AUTOMATION_BYPASS_SECRET:-}" ]]; then
  headers=(-H "x-vercel-protection-bypass: $VERCEL_AUTOMATION_BYPASS_SECRET")
fi
get() { curl -fsS --retry 15 --retry-delay 1 --retry-all-errors --max-time 10 ${headers[@]+"${headers[@]}"} "$base$1"; }

grep -q "UniSwap" <<<"$(get /login)" || { echo "$base/login answered without the UniSwap page" >&2; exit 1; }
echo "ok: $base/login"

if [[ "${2:-}" == "--with-database" ]]; then
  grep -q '"status":"ok"' <<<"$(get /api/health)" || { echo "$base cannot reach Supabase" >&2; exit 1; }
  echo "ok: $base/api/health"
fi
