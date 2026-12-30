# Read by the deploy and backup workflows, so nobody copies these by hand.
output "site_url" {
  value = local.site_url
}

output "vercel_bypass_secret" {
  value     = vercel_project_protection_bypass.ci.secret
  sensitive = true
}

locals {
  pooler_url = lookup(data.supabase_pooler.app.url, "session", "")
}

output "database_url" {
  # Refuses to connect without encryption.
  value = join("", [
    replace(local.pooler_url, "[YOUR-PASSWORD]", random_password.database.result),
    strcontains(local.pooler_url, "?") ? "&" : "?",
    "sslmode=require",
  ])
  sensitive = true
}

output "backup_access_key_id" {
  value = cloudflare_account_token.bucket["backups"].id
}

output "backup_secret_access_key" {
  value     = sha256(cloudflare_account_token.bucket["backups"].value)
  sensitive = true
}
