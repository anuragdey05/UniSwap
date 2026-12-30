terraform {
  required_version = "~> 1.17"

  required_providers {
    cloudflare = { source = "cloudflare/cloudflare", version = "~> 5.30" }
    random     = { source = "hashicorp/random", version = "~> 3.7" }
    supabase   = { source = "supabase/supabase", version = "~> 1.13" }
    vercel     = { source = "vercel/vercel", version = "~> 5.34" }
  }

  # State holds secrets, so it lives in a private R2 bucket, never in this public repository.
  # The endpoint and credentials come from the workflow.
  backend "s3" {
    bucket                      = "uniswap-tfstate"
    key                         = "production.tfstate"
    region                      = "auto"
    use_lockfile                = true
    use_path_style              = true
    skip_credentials_validation = true
    skip_metadata_api_check     = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_s3_checksum            = true
  }
}

# Tokens come from CLOUDFLARE_API_TOKEN, SUPABASE_ACCESS_TOKEN and VERCEL_API_TOKEN.
provider "cloudflare" {}
provider "supabase" {}
provider "vercel" {}
