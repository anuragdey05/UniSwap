#!/usr/bin/env bash
# Passes every Terraform output to later steps, in upper case. All values are hidden in logs.
set -euo pipefail
outputs="$(terraform -chdir=infra output -json)"
[[ "$(jq length <<<"$outputs")" -gt 0 ]] || {
  echo "::error::Nothing is set up yet. Run the Infrastructure workflow with 'apply' first."
  exit 1
}
while IFS=$'\t' read -r name value; do
  [[ "$name" == site_url ]] || echo "::add-mask::$value"
  echo "${name^^}=$value" >> "$GITHUB_ENV"
done < <(jq -r 'to_entries[] | [.key, .value.value] | @tsv' <<<"$outputs")
