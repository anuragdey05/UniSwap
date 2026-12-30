# Running UniSwap

Everything runs from GitHub Actions. Nobody needs Terraform or a database password on their own computer.

## First deployment

1. Turn on R2 in Cloudflare (it may ask for a payment card, even for free use).
2. In GitHub, open **Settings → Environments**, create `production`, and allow only the `main` branch. Add these to it:

   | Secret | Where it comes from |
   | --- | --- |
   | `CLOUDFLARE_API_TOKEN` | Cloudflare → Manage account → Account API tokens. Permissions: *Workers R2 Storage: Edit* and *Account API Tokens: Edit* |
   | `SUPABASE_ACCESS_TOKEN` | Supabase → Account → Access tokens |
   | `VERCEL_API_TOKEN` | Vercel → Account settings → Tokens |
   | `SMTP_JSON` | Your email service: `{"host":"…","port":587,"user":"…","pass":"…","sender":"…"}`. Needed for sign-in by email |
   | `OAUTH_JSON` | Only for Google or Microsoft sign-in: `{"client_id":"…","secret":"…"}` from the app registered with the university |
   | `SENTRY_AUTH_TOKEN` | Optional. Sentry → Settings → Auth tokens |
   | `TURNSTILE_SECRET_KEY` | Optional. Cloudflare → Turnstile. Set together with `TURNSTILE_SITE_KEY` |

3. Under **Settings → Secrets and variables → Actions → Variables**, add:

   | Variable | Example |
   | --- | --- |
   | `CLOUDFLARE_ACCOUNT_ID` | On the Cloudflare account's overview page |
   | `SUPABASE_ORG_ID` | The short name after `/org/` in the dashboard address |
   | `REGION` | `mumbai`, `singapore`, `sydney`, `frankfurt`, `london`, `virginia` or `oregon`. **Changing it later would replace the database** |
   | `COLLEGE_NAME` | Example College |
   | `COLLEGE_DOMAIN` | `students.example.edu` |
   | `SITE_HOST` | Optional, default `uniswap-campus.vercel.app` |
   | `SIGN_IN_METHOD` | Optional: `email` (default), `google` or `azure` |
   | `AZURE_TENANT_ID` | Required for `azure`: the university's Microsoft tenant ID |
   | `SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT` | Optional, from the Sentry project |
   | `TURNSTILE_SITE_KEY` | Optional |

4. Run the **Infrastructure** workflow with `plan`, read it, then run it with `apply`.
5. Add the variable `DEPLOY_ENABLED` = `true` and run the **Deploy** workflow. From then on, every merge to `main` deploys.

## Every deployment

Build → back up → migrate → deploy to a hidden address → test it → switch the site → test again. If the last test fails, the previous version returns.

The old version keeps running while the database changes, so a migration must work with both versions. To remove a column, first deploy code that no longer uses it, and drop it in a later deployment.

**Undo a deployment:** Vercel → Deployments → previous one → Instant Rollback. The free plan can go back one version. This does not undo migrations; write a new one instead.

## Backups

- Every night and before each deployment, to the private bucket `uniswap-backups`. They are deleted after 30 days.
- Every Sunday the newest backup is restored into an empty database and every row count is compared.
- Photos in R2 are not backed up.

**Restore:** download the file from R2, check out the commit that was live at that time, and create an empty Supabase project with its migrations. Then run:

```bash
DATABASE_URL="…" scripts/restore.sh BACKUP.sql.gz --replace-all-data
```

Try it on a new project first. It replaces everything in the target. Students have to sign in again.

## Monitoring

- Sentry receives errors without names, emails, cookies or request contents.
- Sentry also emails when a nightly backup fails or does not run. GitHub stops scheduled workflows after 60 days without repository activity; turn them back on under **Actions → Backup**.
- In Sentry, add one uptime monitor for `https://<site>/api/health`.

## Free plan limits that matter

| Limit | What happens |
| --- | --- |
| Supabase: 200 live connections at once | Pages still work, but live updates stop for the students above it |
| Supabase: pauses after about a week without use | Happens over long breaks. Supabase emails first; resume it in the dashboard |
| Vercel: 1 million requests and 4 CPU-hours a month | Vercel can pause the site, and it does not come back by itself after the 30 days |
| Vercel: non-commercial use only | UniSwap must not charge fees or show ads on this plan |

## Load test

`scripts/load-test.sh` fills a local database with 1,500 students, then 150 browse while 50 bid on the same auction. It checks response times and that the auction still agrees with its bids. It erases the local database.
