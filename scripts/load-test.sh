#!/usr/bin/env bash
# Load tests the API and database with 1,500 students. ERASES the local Supabase database.
# Needs Docker, psql and k6. Usage: scripts/load-test.sh [seconds]
set -euo pipefail
cd "$(dirname "$0")/.."

npx supabase start -x studio,imgproxy,edge-runtime,logflare,vector,postgres-meta,supavisor,storage-api > /dev/null
npx supabase db reset --local > /dev/null
eval "$(npx supabase status -o env | grep -E '^(API_URL|DB_URL|PUBLISHABLE_KEY|JWT_SECRET)=')"
psql "$DB_URL" --quiet -v ON_ERROR_STOP=1 -f tests/load/data.sql

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
# Signs the students in without 1,500 emails. Works only with the local, public signing secret.
psql "$DB_URL" -Atc "select user_id from public.profiles order by user_id" | JWT_SECRET="$JWT_SECRET" node -e '
  const { createHmac } = require("node:crypto");
  const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const students = require("node:fs").readFileSync(0, "utf8").trim().split("\n").map((id) => {
    const body = part({ alg: "HS256", typ: "JWT" }) + "." + part({ sub: id, role: "authenticated", aud: "authenticated", exp });
    return { id, token: body + "." + createHmac("sha256", process.env.JWT_SECRET).update(body).digest("base64url") };
  });
  console.log(JSON.stringify(students));' > "$work/students.json"

auction="$(psql "$DB_URL" -Atc "select listing_id from public.auctions")"
status=0
k6 run --quiet --no-usage-report -e STUDENTS_FILE="$work/students.json" -e SUPABASE_URL="$API_URL" -e SUPABASE_KEY="$PUBLISHABLE_KEY" \
  -e AUCTION_ID="$auction" -e STARTED_AT="$(($(date +%s) * 1000))" -e DURATION="${1:-45}" tests/load/campus.js || status=$?

# However many bids arrive together, the auction must agree with its own history.
broken="$(psql "$DB_URL" -Atc "
  select count(*) from public.auctions a
  where a.bid_count <> (select count(*) from public.bids b where b.listing_id = a.listing_id)
     or a.highest_max_bid is distinct from (select max(maximum_amount) from public.bids b where b.listing_id = a.listing_id)
     or a.current_price > a.highest_max_bid")"
echo "Bids accepted: $(psql "$DB_URL" -Atc "select count(*) from public.bids"); auctions that disagree with their bids: $broken"
[[ "$broken" == 0 ]] || status=1
exit "$status"
