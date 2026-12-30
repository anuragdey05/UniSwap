#!/usr/bin/env bash
# Opens the Terraform state in R2, creating its bucket the first time.
# R2's S3 credentials are derived from the API token: its id, and the SHA-256 of its value.
set -euo pipefail
: "${CLOUDFLARE_API_TOKEN:?add this secret in the repository settings}"
: "${CLOUDFLARE_ACCOUNT_ID:?add this variable in the repository settings}"
api="https://api.cloudflare.com/client/v4"
account="$api/accounts/$CLOUDFLARE_ACCOUNT_ID"

cf() { curl -sS --max-time 30 -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" "$@"; }

# A token belongs either to the account or to a user, and each kind has its own check.
token_id="$(cf "$account/tokens/verify" | jq -r '.result.id // empty')"
[[ -n "$token_id" ]] || token_id="$(cf "$api/user/tokens/verify" | jq -r '.result.id // empty')"
[[ -n "$token_id" ]] || { echo "::error::Cloudflare did not accept CLOUDFLARE_API_TOKEN."; exit 1; }

bucket="$(cf "$account/r2/buckets/uniswap-tfstate")"
if [[ "$(jq -r .success <<<"$bucket")" != "true" ]]; then
  created="$(cf -X POST "$account/r2/buckets" --data '{"name":"uniswap-tfstate"}')"
  [[ "$(jq -r .success <<<"$created")" == "true" ]] || {
    echo "::error::Could not create the state bucket: $(jq -r '[.errors[]?.message] | join("; ")' <<<"$created"). Is R2 turned on in Cloudflare?"
    exit 1
  }
fi

secret="$(printf %s "$CLOUDFLARE_API_TOKEN" | sha256sum | cut -d' ' -f1)"
echo "::add-mask::$secret"
export AWS_ACCESS_KEY_ID="$token_id" AWS_SECRET_ACCESS_KEY="$secret"
export AWS_ENDPOINT_URL_S3="https://$CLOUDFLARE_ACCOUNT_ID.r2.cloudflarestorage.com"
{
  echo "AWS_ACCESS_KEY_ID=$AWS_ACCESS_KEY_ID"
  echo "AWS_SECRET_ACCESS_KEY=$AWS_SECRET_ACCESS_KEY"
  echo "AWS_ENDPOINT_URL_S3=$AWS_ENDPOINT_URL_S3"
} >> "$GITHUB_ENV"

terraform -chdir=infra init -input=false
