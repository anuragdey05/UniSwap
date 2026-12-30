<div align="center">

# UniSwap

**A verified, campus-only marketplace for students.**

Buy, sell and auction things within your college, with fixed-price listings, offers and timed auctions. Only students with a verified college email can get in.

![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%7C%20Auth%20%7C%20Realtime-3FCF8E?logo=supabase&logoColor=white)
![Status](https://img.shields.io/badge/status-in%20development-orange)

<img src="docs/screenshots/01-discover.png" alt="UniSwap browse page with auctions ending soon and the latest listings" width="820"/>

</div>

---

## Why

Campus buy-and-sell groups are noisy, unverified and full of strangers. UniSwap keeps everything inside one college, so every buyer and seller is a real, verified student.

## How it works

- **Verified sign-in.** Students sign in with a one-time code sent to their college email. Each college is its own private space.
- **Three ways to sell.** Fixed price, offers, or a timed auction.
- **Fair auctions.** Proxy bidding keeps each bidder's maximum private. Bids use the database's clock and a row lock, so two bids can't collide. A bid in the last two minutes extends the auction by two minutes, which stops last-second sniping.
- **Reliable closing.** Auctions are finalised by a scheduled Supabase Cron job that is safe to run twice.
- **No payments on the platform.** In the pilot, students pay and hand over items in person. UniSwap handles discovery, bidding, messaging, confirmation and reputation.

## Tech

- Next.js 16, React 19, TypeScript
- Supabase: Auth (email OTP), Postgres with row-level tenant isolation, Storage, Realtime and Cron
- Vercel for hosting

## Run it locally

```bash
git clone https://github.com/anuragdey05/UniSwap.git
cd UniSwap
npm install
cp .env.example .env.local   # add your Supabase URL and publishable key
```

1. Apply the SQL in `supabase/migrations` to a Supabase project.
2. Run `supabase/categories.sql`, then set your college name and email domain in `supabase/seed.sql` and run it.
3. Create a private Cloudflare R2 bucket for photos and fill in the `R2_*` settings. `.env.example` explains every setting.
4. Start the app with `npm run dev`.

Run `npm run check` and `npm run build` before committing.

### Browser tests

`npm run test:e2e` signs in real test students and takes them through selling with photos, buying, offers, auctions with live bids, chat and reviews. It needs only Docker, because it starts its own Supabase and photo storage, and it resets that local database each time. Run `npx playwright install chromium` once first.

### Backend tests

`npm run test:backend` runs every marketplace rule, including simultaneous bids and purchases, against a throwaway database. It needs any Postgres 16 or later that allows creating databases and extensions, at `TEST_DATABASE_URL` (default `postgres://postgres@127.0.0.1:5432/postgres`). `npm run db:test` checks access rules on a local Supabase, which needs Docker.

After changing a migration, regenerate `lib/database.types.ts` with `npm run db:types`.

## Roadmap

- [x] App scaffold and responsive discovery page
- [x] Core database, tenant isolation and proxy bidding
- [x] College-email OTP sign-in and onboarding
- [x] Listing creation, image upload, search and saved items
- [x] Offers, Buy Now, handoff confirmation and reviews
- [x] Realtime chat and notifications, reporting and blocking
- [x] Automated tests
- [ ] Student-admin screens, monitoring and Vercel deployment
