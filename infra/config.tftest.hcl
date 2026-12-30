# Runs without accounts: every provider is replaced by a stand-in.
mock_provider "cloudflare" {
  mock_resource "cloudflare_account_token" {
    defaults = { id = "token-id", value = "token-value" }
  }
}
mock_provider "random" {}
mock_provider "vercel" {}
mock_provider "supabase" {
  mock_resource "supabase_project" {
    defaults = { id = "abcdefghijklmnopqrst" }
  }
  mock_data "supabase_pooler" {
    defaults = { url = { session = "postgresql://postgres.ref:[YOUR-PASSWORD]@pooler.example.com:5432/postgres" } }
  }
}

variables {
  cloudflare_account_id = "account"
  supabase_org_id       = "org"
  region                = "mumbai"
  college_domain        = "students.example.edu"
}

run "without_mail_server" {
  assert {
    condition     = !can(jsondecode(supabase_settings.app.auth).rate_limit_email_sent)
    error_message = "The email limit can only be raised with an own mail server."
  }
  assert {
    condition     = jsondecode(supabase_settings.app.auth).mailer_autoconfirm == false
    error_message = "Students must prove they own their college address."
  }
  assert {
    condition     = strcontains(jsondecode(supabase_settings.app.auth).mailer_templates_magic_link_content, "{{ .Token }}")
    error_message = "Sign-in emails must contain the code."
  }
  assert {
    condition     = strcontains(output.database_url, random_password.database.result) && !strcontains(output.database_url, "[YOUR-PASSWORD]") && endswith(output.database_url, "?sslmode=require")
    error_message = "The database address must contain the password."
  }
  assert {
    condition     = alltrue([for v in vercel_project_environment_variables.web.variables : v.sensitive if contains(["R2_SECRET_ACCESS_KEY", "SUPABASE_SECRET_KEY", "CRON_SECRET"], v.key)])
    error_message = "Secrets must be marked sensitive."
  }
}

run "with_mail_server" {
  variables {
    smtp = { host = "smtp.example.com", port = 587, user = "u", pass = "p", sender = "hi@example.com" }
  }
  assert {
    condition     = jsondecode(supabase_settings.app.auth).rate_limit_email_sent >= 1500
    error_message = "Every student must be able to sign in within an hour."
  }
}

run "placeholder_domain_is_refused" {
  command = plan
  variables {
    college_domain = "college.edu"
  }
  expect_failures = [var.college_domain]
}

run "half_a_captcha_is_refused" {
  command = plan
  variables {
    turnstile_secret_key = "secret"
  }
  expect_failures = [var.turnstile_secret_key]
}

run "microsoft_without_a_tenant_is_refused" {
  command = plan
  variables {
    sign_in_method = "azure"
    oauth          = { client_id = "id", secret = "secret" }
  }
  expect_failures = [var.sign_in_method]
}

run "microsoft_uses_the_university_tenant" {
  variables {
    sign_in_method  = "azure"
    oauth           = { client_id = "id", secret = "secret" }
    azure_tenant_id = "11111111-2222-3333-4444-555555555555"
  }
  assert {
    condition     = jsondecode(supabase_settings.app.auth).external_azure_url == "https://login.microsoftonline.com/11111111-2222-3333-4444-555555555555"
    error_message = "Microsoft sign-in must be limited to the university."
  }
}
