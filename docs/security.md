# Security

## Database

- Clients read through row-level security and never write to a table directly. Every write is a `security definer` function that checks the caller.
- New tables and functions start closed. Grant access explicitly in the migration that creates them.
- `auctions.highest_max_bid`, `reserve_price`, `highest_bidder_id` and `profiles.status` are hidden from clients, so list columns instead of using `select *`.
- `private.current_institution_id()` is null for suspended students. Compare with `is distinct from`, because `<>` lets null through.
- Reject `'NaN'` amounts. Postgres sorts it above every number.
- Call `private.enforce_rate_limit(action, max, window)` in any function that students can spam.

## Web app

- `proxy.ts` requires a signed-in student for every page except those in `PUBLIC_PATHS`, and answers 503 if the Supabase settings are missing in production.
- Scripts run only with the per-request nonce. Next.js adds it to its own scripts; pass it to any `<Script>` you add.
- To let the browser reach a new host, add it in `lib/security/csp.ts`.
- Only `NEXT_PUBLIC_` settings may reach the browser. Never give a secret that prefix.

## Settings to apply on the hosted Supabase project

`supabase/config.jsonc` configures the local stack. The hosted project needs the same `auth` values:

| Setting | Value | Why |
| --- | --- | --- |
| Confirm email | on | Otherwise anyone can register a college address they do not own |
| Email code expiry | 600 seconds | Leaves little time to guess a code |
| Minimum password length | 16 | The app has no passwords, but Supabase's API still accepts them |
| Secure password change | on | Same reason |
| Sign-ins and verifications | 150 per 5 minutes per address | Students share campus Wi-Fi addresses |
| Token refreshes | 1,800 per 5 minutes per address | Same reason |
| Emails | 1,500 per hour | Needs your own SMTP service |
| CAPTCHA | Turnstile | Turn on once the login page sends its token |
