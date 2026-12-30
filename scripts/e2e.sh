#!/usr/bin/env bash
# Runs the browser tests against a real local Supabase and a local S3 server.
# Needs Docker. Extra arguments go to Playwright: npm run test:e2e -- chat.spec.ts
# Set E2E_KEEP=1 to leave the services running for the next run.
set -euo pipefail
cd "$(dirname "$0")/.."

supabase="npx supabase"
photos=uniswap-e2e-photos
photos_image=docker.io/chrislusf/seaweedfs@sha256:99e4fa17c0e5e449e75faa67957a6216b4c342f9c5ab868474c25d5f028c3aef

stop() {
  [ -n "${E2E_KEEP:-}" ] && return
  docker rm -f "$photos" >/dev/null 2>&1 || true
  $supabase stop --no-backup >/dev/null 2>&1 || true
}
trap stop EXIT

$supabase start -x studio,imgproxy,edge-runtime,logflare,vector,postgres-meta,supavisor,storage-api >/dev/null
$supabase db reset --local >/dev/null
eval "$($supabase status -o env | grep -E '^(API_URL|PUBLISHABLE_KEY|SECRET_KEY|MAILPIT_URL)=')"

if ! docker inspect "$photos" >/dev/null 2>&1; then
  docker run -d --name "$photos" -p 127.0.0.1:9100:8333 "$photos_image" server -s3 -dir=/data >/dev/null
  setup='s3.configure -access_key=e2e-key -secret_key=e2e-secret -user=e2e -actions=Admin -apply
s3.bucket.create -name photos'
  for _ in $(seq 30); do
    if echo "$setup" | docker exec -i "$photos" weed shell 2>&1 | grep 'created bucket' >/dev/null; then break; fi
    sleep 1
  done
fi

export NEXT_PUBLIC_SUPABASE_URL="$API_URL"
export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE_KEY"
export NEXT_PUBLIC_APP_URL=http://localhost:3100
export NEXT_PUBLIC_SIGN_IN_METHOD=email
export NEXT_PUBLIC_COLLEGE_DOMAIN=college.edu
export NEXT_PUBLIC_TURNSTILE_SITE_KEY=
export R2_ENDPOINT=http://localhost:9100 R2_BUCKET=photos
export R2_ACCESS_KEY_ID=e2e-key R2_SECRET_ACCESS_KEY=e2e-secret
export SUPABASE_SECRET_KEY="$SECRET_KEY" CRON_SECRET=e2e-cron-secret
export E2E_DB_CONTAINER=supabase_db_UniSwap E2E_MAIL_URL="$MAILPIT_URL"

npm run build

# Auth sends its built-in email, which has no code, until it has loaded ours.
for _ in $(seq 30); do
  if docker logs supabase_auth_UniSwap 2>&1 | grep 'reloaded template type: confirmation' >/dev/null; then break; fi
  sleep 1
done
npx playwright test "$@"
