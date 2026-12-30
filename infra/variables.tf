variable "cloudflare_account_id" {
  type = string
}

variable "supabase_org_id" {
  description = "The short name after /org/ in the Supabase dashboard address."
  type        = string
}

variable "region" {
  description = "Where the database and server code run. Changing it later deletes the database."
  type        = string

  validation {
    condition     = contains(keys(local.regions), var.region)
    error_message = "Use one of: mumbai, singapore, frankfurt, london, virginia, oregon, sydney."
  }
}

variable "site_host" {
  description = "Address students open, without https://."
  type        = string
  default     = "uniswap-campus.vercel.app"
}

variable "college_domain" {
  description = "The part of student email addresses after the @."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9.-]+\\.[a-z]+$", var.college_domain)) && var.college_domain != "college.edu"
    error_message = "Set the real college email domain, in lower case."
  }
}

variable "sign_in_method" {
  type    = string
  default = "email"

  validation {
    condition     = contains(["email", "google", "azure"], var.sign_in_method)
    error_message = "Use email, google or azure."
  }

  validation {
    condition     = var.sign_in_method == "email" || var.oauth != null
    error_message = "Google and Microsoft sign-in need the OAUTH_JSON secret."
  }

  validation {
    condition     = var.sign_in_method != "azure" || can(regex("^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$", var.azure_tenant_id))
    error_message = "Microsoft sign-in needs the university's own tenant ID. Without it, anyone could claim a student's email address."
  }
}

variable "oauth" {
  description = "The university's Google or Microsoft app."
  type        = object({ client_id = string, secret = string })
  default     = null
  sensitive   = true
}

variable "azure_tenant_id" {
  type    = string
  default = ""
}

variable "sentry_dsn" {
  type    = string
  default = ""
}

variable "turnstile_site_key" {
  type    = string
  default = ""
}

variable "turnstile_secret_key" {
  type      = string
  default   = ""
  sensitive = true

  validation {
    condition     = (var.turnstile_secret_key == "") == (var.turnstile_site_key == "")
    error_message = "Set both Turnstile keys or neither. With only the secret key, nobody can sign in."
  }
}

# Without SMTP, Supabase only emails the project's own team, a couple of times an hour.
variable "smtp" {
  type = object({
    host   = string
    port   = number
    user   = string
    pass   = string
    sender = string
  })
  default   = null
  sensitive = true
}
