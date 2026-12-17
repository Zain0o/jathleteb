# Launch checklist — 12 December 2026

The [readiness audit](PRODUCTION_READINESS.md) and [operations record](PRODUCTION_OPERATIONS.md) describe November rehearsals. The platform code is now on `main`. Public launch still needs approval and evidence on the final domain. The plan is to serve the website and API together on Render in Frankfurt, with Supabase in London for PostgreSQL and private storage. Vercel serves static previews.

## Done in code

- Security audit completed and dated 16 December 2026: [pre-live security audit](SECURITY_AUDIT_2026-12.md) covers the free scanners, the 20-point checklist and findings across `/api/*`, Stripe checkout/webhooks and private media.
- Prices: £250 12-week programme, £25 weekly PDF, £50 customised 7-day plan, £200 for 4 weeks and £500 for 12 weeks of coaching (25-client cap, waiting list).
- Per-product purchase terms ticked before payment, repeated on the Stripe page, recorded with the order and emailed on confirmation (`server/consent.mjs`, `src/platform/consent.ts`).
- Ask JathleteB uses fixed answers, identifies itself as automated when asked and offers a 48-hour handoff to Josh. The server checks access before returning paid guide text. Website checks run `npm run check:guide-bundle` after the build.
- Repeat a week and the week-12 retest.
- The technique video map covers 61 of 64 exercise names across 50 video slugs. Eight programme pictures are wired in. Verify the uploaded files separately.
- Coach MFA, protected media, confirmation-email worker, health check.

## Before public launch

1. **Josh answers the open questions** (listed in `TODO(Josh)` comments and the docs). Two block publishing: what counts as "opened" for the £250 programme, and when the £50 no-refund rule starts. Coach Studio refuses to publish `programme` and `customised` rows until `unsettledRefundTerms` in `server/consent.mjs` is cleared.
2. **Legal check** of the purchase wording (the £100 coaching setup fee, the customised-plan "work already done" line), the privacy notice and the terms.
3. **Stripe**. Reconcile the individual account with JATHLETEB LTD (15282754). Check the one-off GBP Prices against the offer above in each mode. Add programme, weekly PDF and customised plan Price IDs in Coach Studio. Register [the webhook and events](COURSE_PLATFORM.md#test-payments) in the matching Stripe environment.
4. **Accounts in Josh's name**. Confirm ownership, recovery and MFA for all providers. [Supabase and Resend](SUPABASE_SETUP.md) were provisioned through Zain's Vercel team. Check Render access separately.
5. **Paid plans**. Get Josh’s approval before upgrading. Verify always-on hosting for the email worker, database backups and file limits against the proposed Render and Supabase plans.
6. **Production data**. Provision a dedicated database and private bucket with a scoped runtime role. Keep them separate from the sandbox.
7. **Host configuration**. Use the [settings below](#production-settings) and [local example](../.env.example). Keep live payments disabled during rehearsal.
8. **Upload the videos**. Run `node scripts/import-exercise-videos.mjs <folder> --dry-run` with the intended `DATABASE_URL`, `DATABASE_SCHEMA`, storage settings and upload limit in the process environment. Check the target database, bucket and file list before replacing `--dry-run` with `--confirm`. The script defaults to local storage and PGlite when settings are absent. See [exercise videos](EXERCISE_VIDEOS.md).
9. **Backups**: scheduled off-site copies of the database and the storage objects (Supabase backups exclude stored files), and a restore drill.
10. **Alerts**: external uptime, 5xx, Stripe webhook and Resend delivery alerts routed to an inbox someone reads.
11. **Coach account**: Josh sets his password, verifies his email, enrols an authenticator and saves backup codes.
12. **Public copy**. Once the offers are approved and available, review the preview text and checkout links in `src/components/Programmes.tsx` and `src/data.ts`. Finalise the draft terms and privacy notice in `src/legal/content.ts`, including provider regions, transfers, injury information, retention and sample workspace wording.
13. **Domain**. With approval, verify Cloudflare DNS and HTTPS for `jathleteb.com`, preserve mail records and keep a rollback target. Align `APP_ORIGIN`, Stripe endpoints and the preview URLs in `index.html`, `scripts/prerender.mjs`, `public/sitemap.xml` and `public/robots.txt`. Check the rebuilt canonical and social links.
14. **Rehearse** each offer on the final origin in Stripe test mode, including signed webhooks, confirmation emails, access and revocation. Obtain the owner's approval before a small live payment, reconciliation and refund. Check advertised wallets on supported devices before announcing.

## Production settings

- **Startup**. The Docker image sets `NODE_ENV=production`, `HOST=0.0.0.0`, `API_PORT=3001` and `SERVE_WEBSITE=1`. Set the exact HTTPS `APP_ORIGIN` without a path or trailing slash, `DATABASE_URL`, `RESEND_API_KEY`, `MAIL_FROM` and [`COACH_MFA_KEY`](COACH_SECURITY.md). Keep `SEED_SAMPLE_COURSES=0`. If the Vercel site proxies API writes here, set `APP_ALLOWED_ORIGINS` to its exact HTTPS origin (for example `https://jathleteb-site.vercel.app`); leave it empty to accept only `APP_ORIGIN`.
- **Data**. Confirm `DATABASE_SCHEMA` explicitly (new network default `jathleteb_private`). For [private Supabase storage](SUPABASE_SETUP.md), set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_MEDIA_BUCKET` together. Match `MEDIA_MAX_MB` to the bucket limit and keep `MEDIA_DIRECTORY` writable for staging. Local file storage requires a persistent private volume.
- **Payments**. Set server-only `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. Live keys also require `ALLOW_LIVE_PAYMENTS=1` in production. For [coaching](COACHING_BLOCKS.md), configure `COACHING_FOUR_WEEK_PRICE_ID`, `COACHING_TWELVE_WEEK_PRICE_ID` and the private `COACHING_WHATSAPP_URL`. Keep `COACHING_MONTHLY_PRICE_ID` for any existing subscribers and leave `COACHING_MONTHLY_SALES=0`. Confirm `COACHING_CAPACITY` (default 25).
- **Test-mode course Prices**. `COURSE_PRICE_ID_PROGRAMME`, `COURSE_PRICE_ID_ROUTINE` and `COURSE_PRICE_ID_CUSTOM` supply the one-off Prices for 12-week programmes, weekly routine PDFs and the customised plan **only while `STRIPE_SECRET_KEY` is a test key**. They are unused in live mode, where checkout reads the `price_id` stored on each course row; original `course` rows always use their stored ID. A missing variable leaves that product unavailable in test mode and never falls back to a live Price. See [products](PRODUCTS.md#before-selling).
- **Private drafting**. Leave `GROQ_API_KEY` empty and both `AI_FREE_TIER_VERIFIED` and `AI_DATA_SETTINGS_VERIFIED` at `0`. The [customer form](COACHING_INTAKE_AND_REVIEW.md) always sends `aiConsent: false`.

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

Verify two distinct client IPs get independent API limits (180 per minute) and
that sign-in limits failed attempts per account (12 per 15 minutes) with a
looser per-address backstop (40 sign-in requests per 15 minutes). Spoofed
headers must not change buckets with both settings off. Stripe delivery has its own 1,000-per-minute
bucket per resolved IP, so visitor traffic cannot consume it; signature
verification and event deduplication still apply. These are in-memory limits
per server process, not a distributed limit across replicas.
