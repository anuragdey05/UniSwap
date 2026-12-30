#!/usr/bin/env bash
# Checks that a running UniSwap answers. Usage: scripts/smoke.sh http://localhost:3000
set -euo pipefail
base="${1:?usage: smoke.sh BASE_URL}"
base="${base%/}"

# Vercel preview URLs can be protected; the bypass secret lets automation through.
headers=()
if [[ -n "${VERCEL_AUTOMATION_BYPASS_SECRET:-}" ]]; then
  headers=(-H "x-vercel-protection-bypass: $VERCEL_AUTOMATION_BYPASS_SECRET")
fi

body="$(curl -fsS --retry 15 --retry-delay 1 --retry-all-errors --max-time 10 ${headers[@]+"${headers[@]}"} "$base/login")"
grep -q "UniSwap" <<<"$body" || { echo "$base/login answered without the UniSwap page" >&2; exit 1; }
echo "ok: $base/login"
