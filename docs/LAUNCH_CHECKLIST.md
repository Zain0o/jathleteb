# Launch checklist — 11 December 2026

[Production readiness](PRODUCTION_READINESS.md) and [production operations](PRODUCTION_OPERATIONS.md) are dated 12 November 2026. This page lists what is still open for a public launch as of 11 December 2026, after the 12-week programmes, £25 PDFs, £50 customised plan, 4- and 12-week coaching, the assistant, exercise videos and programme pictures were built. It adds no decisions: anything marked "Josh" or "Zain" is still theirs to decide.

## Done in code

- Prices: £250 12-week programme, £25 weekly PDF, £50 customised 7-day plan, £200 for 4 weeks and £500 for 12 weeks of coaching (25-client cap, waiting list).
- Per-product purchase terms ticked before payment, repeated on the Stripe page, recorded with the order and emailed on confirmation (`server/consent.mjs`, `src/platform/consent.ts`).
- Ask JathleteB assistant (no AI branding, honest if sincerely asked, 48-hour handoff); guide text only goes to paying customers (`npm run check:guide-bundle`).
- Repeat a week and the week-12 retest.
- 56 technique videos converted and mapped to 61 of 64 exercises; eight programme pictures wired in.
- Coach MFA, protected media, confirmation-email worker, health check.

## Needs a person (in order)

1. **Josh answers the open questions** (listed in `TODO(Josh)` comments and the docs). Two block publishing: what counts as "opened" for the £250 programme, and when the £50 no-refund rule starts. Coach Studio refuses to publish `programme` and `customised` rows until `unsettledRefundTerms` in `server/consent.mjs` is cleared.
2. **Legal check** of the purchase wording (the £100 coaching setup fee, the customised-plan "work already done" line), the privacy notice and the terms.
3. **Stripe**: Josh's account is set up as an individual; reconcile it with JATHLETEB LTD (15282754). Create live Prices (£250, £25, £50, £200, £500), enter them in Coach Studio and the `COACHING_*_PRICE_ID` variables, and register the live webhook.
4. **Accounts in Josh's name**: Supabase, Resend and Render are in Zain's Vercel team today (`SUPABASE_SETUP.md`). Agree ownership and MFA.
5. **Paid plans**: always-on Render instance (the free plan sleeps, so confirmation emails stall) and Supabase Pro (no pausing, daily database backups, higher per-file limit). Recommended, not yet approved: the budget decision is Josh's.
6. **Production data**: use a dedicated database and storage bucket rather than the sandbox's shared project, with a scoped runtime role.
7. **Environment variables** on the host: see `.env.example`. Production needs `NODE_ENV=production`, HTTPS `APP_ORIGIN`, `DATABASE_URL`, `DATABASE_SCHEMA`, `RESEND_API_KEY`, `MAIL_FROM`, `COACH_MFA_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, the three coaching Price IDs, `COACHING_WHATSAPP_URL`, the three `SUPABASE_*` values and `SERVE_WEBSITE=1`. Live payments also need `ALLOW_LIVE_PAYMENTS=1`. Leave `GROQ_API_KEY` empty unless AI drafting is verified.
8. **Upload the videos**: `node scripts/import-exercise-videos.mjs <folder> --dry-run`, then `--confirm`, with the production `SUPABASE_*` values ([exercise videos](EXERCISE_VIDEOS.md)).
9. **Backups**: scheduled off-site copies of the database and the storage objects (Supabase backups exclude stored files), and a restore drill.
10. **Alerts**: external uptime, 5xx, Stripe webhook and Resend delivery alerts routed to an inbox someone reads.
11. **Coach account**: Josh sets his password, verifies his email, enrols an authenticator and saves backup codes.
12. **Public copy to switch at go-live** (still describes a preview): the landing price note and FAQ answers in `src/components/Programmes.tsx` and `src/data.ts`, the "pre-launch" and "sample workspace" sentences in `src/legal/content.ts`, and the hosting sentence in the privacy notice, which still names Vercel for the website.
13. **Domain**: Cloudflare DNS for `jathleteb.com` (preserve mail records), then update `index.html`, `public/sitemap.xml`, `public/robots.txt` and the origin in the build from `jathleteb-site.vercel.app`.
14. **Rehearse** on the final origin in Stripe test mode, then one small live payment and refund, before announcing.
15. **CI check**: add `npm run check:guide-bundle` to `.github/workflows/quality.yml` (needs the GitHub `workflow` scope).

## Client IPs and rate limits

Both proxy settings are off by default: without them, forwarding headers are
ignored and rate limits use the socket IP. Behind Render's proxy this can put
multiple visitors in the same bucket.

For Cloudflare, set `TRUST_CLOUDFLARE_IP=1` only after origin access controls
ensure requests can arrive only through your trusted Cloudflare path and that
Cloudflare overwrites `CF-Connecting-IP`. DNS proxying alone does not block the
direct Render URL. Verify that direct-origin requests are rejected before
enabling this setting; if this cannot be guaranteed, leave it at `0`.
This mode accepts a single valid IPv4 or IPv6 address, preserves the limiter's IPv6 /64 subnet buckets and IPv4-mapped address normalization,
and falls back to the normal request IP for missing or invalid headers.

Alternatively, `TRUSTED_PROXY_CIDR` accepts a comma-separated list of controlled
proxy IPs/CIDRs for Fastify's right-to-left `X-Forwarded-For` trust-chain handling.
Use only proxies that sanitize forwarding headers; never trust every address or
a shared Render ingress without origin access controls. Cloudflare's valid
header takes precedence when both settings are enabled.

Verify two distinct client IPs get independent login limits (12 requests per
15 minutes) and API limits (180 per minute). Spoofed headers must not change
buckets with both settings off. Stripe delivery has its own 1,000-per-minute
bucket per resolved IP, so visitor traffic cannot consume it; signature
verification and event deduplication still apply. These are in-memory limits
per server process, not a distributed limit across replicas.
