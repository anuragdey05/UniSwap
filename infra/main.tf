locals {
  # Server code runs next to the database, so each page makes short round trips.
  regions = {
    mumbai    = { supabase = "ap-south-1", vercel = "bom1", r2 = "apac" }
    singapore = { supabase = "ap-southeast-1", vercel = "sin1", r2 = "apac" }
    sydney    = { supabase = "ap-southeast-2", vercel = "syd1", r2 = "oc" }
    frankfurt = { supabase = "eu-central-1", vercel = "fra1", r2 = "weur" }
    london    = { supabase = "eu-west-2", vercel = "lhr1", r2 = "weur" }
    virginia  = { supabase = "us-east-1", vercel = "iad1", r2 = "enam" }
    oregon    = { supabase = "us-west-2", vercel = "pdx1", r2 = "wnam" }
  }
  region   = local.regions[var.region]
  site_url = "https://${var.site_host}"
}

# --- Database, sign-in and live updates -------------------------------------

resource "random_password" "database" {
  length  = 32
  special = false # The password goes inside connection addresses.
}

resource "supabase_project" "app" {
  organization_id   = var.supabase_org_id
  name              = "uniswap"
  region            = local.region.supabase
  database_password = random_password.database.result

  lifecycle {
    prevent_destroy = true
  }
}

resource "supabase_settings" "app" {
  project_ref     = supabase_project.app.id
  ssl_enforcement = true

  api = jsonencode({
    db_schema            = "public"
    db_extra_search_path = "public,extensions"
    max_rows             = 1000
  })

  auth = jsonencode(merge(
    # The reasons for these values are in docs/security.md. supabase/config.jsonc
    # holds the same ones for local use.
    {
      site_url                         = local.site_url
      uri_allow_list                   = "${local.site_url}/auth/callback"
      external_anonymous_users_enabled = false
      mailer_autoconfirm               = false
      mailer_otp_length                = 6
      mailer_otp_exp                   = 600
      password_min_length              = 16
      rate_limit_otp                   = 150
      rate_limit_verify                = 150
      rate_limit_token_refresh         = 1800

      security_update_password_require_reauthentication = true
    },
    {
      for kind in ["confirmation", "magic_link"] :
      "mailer_subjects_${kind}" => "Your UniSwap code: {{ .Token }}"
    },
    {
      for kind in ["confirmation", "magic_link"] :
      "mailer_templates_${kind}_content" => file("${path.module}/../supabase/templates/sign-in-code.html")
    },
    {
      external_google_enabled = var.sign_in_method == "google"
      external_azure_enabled  = var.sign_in_method == "azure"
    },
    var.sign_in_method == "google" ? {
      external_google_client_id = var.oauth.client_id
      external_google_secret    = var.oauth.secret
    } : {},
    var.sign_in_method == "azure" ? {
      external_azure_client_id = var.oauth.client_id
      external_azure_secret    = var.oauth.secret
      external_azure_url       = "https://login.microsoftonline.com/${var.azure_tenant_id}"
    } : {},
    var.turnstile_secret_key == "" ? {} : {
      security_captcha_enabled  = true
      security_captcha_provider = "turnstile"
      security_captcha_secret   = var.turnstile_secret_key
    },
    var.smtp == null ? {} : {
      smtp_host          = var.smtp.host
      smtp_port          = tostring(var.smtp.port)
      smtp_user          = var.smtp.user
      smtp_pass          = var.smtp.pass
      smtp_admin_email   = var.smtp.sender
      smtp_sender_name   = "UniSwap"
      smtp_max_frequency = 60
      # All 1,500 students can sign in within the same hour on launch day.
      rate_limit_email_sent = 1500
    },
  ))
}

resource "supabase_apikey" "browser" {
  project_ref = supabase_project.app.id
  name        = "web_browser"
  type        = "publishable"
}

resource "supabase_apikey" "server" {
  project_ref = supabase_project.app.id
  name        = "web_server"
  type        = "secret"
}

data "supabase_pooler" "app" {
  project_ref = supabase_project.app.id
}

# --- Photos and backups ------------------------------------------------------

resource "cloudflare_r2_bucket" "photos" {
  account_id = var.cloudflare_account_id
  name       = "uniswap-photos"
  location   = local.region.r2

  lifecycle {
    prevent_destroy = true
  }
}

resource "cloudflare_r2_bucket_cors" "photos" {
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.photos.name
  rules = [{
    id = "uploads-from-the-site"
    allowed = {
      methods = ["PUT"]
      origins = [local.site_url]
      headers = ["content-type", "cache-control"]
    }
    max_age_seconds = 3600
  }]
}

resource "cloudflare_r2_bucket" "backups" {
  account_id = var.cloudflare_account_id
  name       = "uniswap-backups"
  location   = local.region.r2

  lifecycle {
    prevent_destroy = true
  }
}

resource "cloudflare_r2_bucket_lifecycle" "backups" {
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.backups.name
  rules = [{
    id         = "delete-after-30-days"
    enabled    = true
    conditions = { prefix = "" }
    delete_objects_transition = {
      condition = { type = "Age", max_age = 30 * 24 * 60 * 60 }
    }
  }]
}

data "cloudflare_account_api_token_permission_groups_list" "bucket_write" {
  account_id = var.cloudflare_account_id
  name       = "Workers%20R2%20Storage%20Bucket%20Item%20Write"
}

# One token per bucket: a leaked website key cannot touch the backups.
resource "cloudflare_account_token" "bucket" {
  for_each   = { photos = cloudflare_r2_bucket.photos.name, backups = cloudflare_r2_bucket.backups.name }
  account_id = var.cloudflare_account_id
  name       = "uniswap ${each.key}"

  policies = [{
    effect            = "allow"
    permission_groups = [for group in data.cloudflare_account_api_token_permission_groups_list.bucket_write.result : { id = group.id }]
    resources = jsonencode({
      "com.cloudflare.edge.r2.bucket.${var.cloudflare_account_id}_default_${each.value}" = "*"
    })
  }]
}

# --- Website -----------------------------------------------------------------

resource "random_password" "cron" {
  length  = 40
  special = false
}

resource "vercel_project" "web" {
  name         = "uniswap-campus"
  framework    = "nextjs"
  node_version = "22.x"

  # GitHub Actions deploys, because the database must be migrated first.
  # The live site stays public; every other deployment address needs a Vercel login.
  vercel_authentication = { deployment_type = "standard_protection_new" }

  resource_config = {
    fluid                    = true
    function_default_regions = [local.region.vercel]
  }
}

resource "vercel_project_protection_bypass" "ci" {
  project_id = vercel_project.web.id
  note       = "GitHub Actions smoke test"
}

resource "vercel_project_domain" "site" {
  project_id = vercel_project.web.id
  domain     = var.site_host
}

locals {
  r2_endpoint = "https://${var.cloudflare_account_id}.r2.cloudflarestorage.com"

  public_env = {
    NEXT_PUBLIC_SUPABASE_URL             = "https://${supabase_project.app.id}.supabase.co"
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = nonsensitive(supabase_apikey.browser.api_key)
    NEXT_PUBLIC_APP_URL                  = local.site_url
    NEXT_PUBLIC_SIGN_IN_METHOD           = var.sign_in_method
    NEXT_PUBLIC_COLLEGE_DOMAIN           = var.college_domain
    NEXT_PUBLIC_TURNSTILE_SITE_KEY       = var.turnstile_site_key
    NEXT_PUBLIC_SENTRY_DSN               = var.sentry_dsn
    R2_ENDPOINT                          = local.r2_endpoint
    R2_BUCKET                            = cloudflare_r2_bucket.photos.name
    R2_ACCESS_KEY_ID                     = cloudflare_account_token.bucket["photos"].id
  }

  secret_env = {
    R2_SECRET_ACCESS_KEY = sha256(cloudflare_account_token.bucket["photos"].value)
    SUPABASE_SECRET_KEY  = supabase_apikey.server.api_key
    CRON_SECRET          = random_password.cron.result
  }
}

resource "vercel_project_environment_variables" "web" {
  project_id = vercel_project.web.id
  variables = concat(
    [for key, value in local.public_env : { key = key, value = value, target = ["production"], sensitive = false } if value != ""],
    [for key, value in local.secret_env : { key = key, value = value, target = ["production"], sensitive = true }],
  )
}
