# Read by the deploy and backup workflows, so nobody copies these by hand.
output "site_url" {
  value = local.site_url
}

output "vercel_project_id" {
  value = vercel_project.web.id
}

output "vercel_bypass_secret" {
  value     = vercel_project_protection_bypass.ci.secret
  sensitive = true
}

output "database_url" {
  value = replace(
    lookup(data.supabase_pooler.app.url, "session", ""),
    "[YOUR-PASSWORD]",
    random_password.database.result,
  )
  sensitive = true
}

output "backup_access_key_id" {
  value = cloudflare_account_token.bucket["backups"].id
}

output "backup_secret_access_key" {
  value     = sha256(cloudflare_account_token.bucket["backups"].value)
  sensitive = true
}
