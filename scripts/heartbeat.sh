#!/usr/bin/env bash
# Tells Sentry that the daily backup ran. Sentry emails when a backup fails or never runs,
# including when GitHub stops the schedule after 60 days without changes.
# Usage: scripts/heartbeat.sh ok|error
set -euo pipefail
[[ -n "${SENTRY_DSN:-}" ]] || { echo "No SENTRY_DSN, so no alert is set up"; exit 0; }
[[ "$SENTRY_DSN" =~ ^https://([^@]+)@([^/]+)/([0-9]+)$ ]] || { echo "SENTRY_DSN is not valid" >&2; exit 1; }
curl -fsS --max-time 20 --retry 3 -H "Content-Type: application/json" \
  "https://${BASH_REMATCH[2]}/api/${BASH_REMATCH[3]}/cron/daily-backup/${BASH_REMATCH[1]}/" \
  --data "{\"status\":\"${1:?}\",\"monitor_config\":{\"schedule\":{\"type\":\"crontab\",\"value\":\"17 21 * * *\"},\"checkin_margin\":180,\"max_runtime\":30,\"timezone\":\"UTC\"}}" > /dev/null
