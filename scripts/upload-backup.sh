#!/usr/bin/env bash
# Stores a backup in the private R2 bucket, which deletes files after 30 days.
set -euo pipefail
file="${1:?usage: upload-backup.sh FILE}"
AWS_ACCESS_KEY_ID="${BACKUP_ACCESS_KEY_ID:?}" AWS_SECRET_ACCESS_KEY="${BACKUP_SECRET_ACCESS_KEY:?}" \
  AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required \
  aws s3 cp "$file" "s3://uniswap-backups/$(basename "$file")" --only-show-errors
echo "Stored $(basename "$file")"
