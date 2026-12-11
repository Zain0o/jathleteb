# Supabase deployment plan

> This guide includes dated provisioning snapshots. See [production readiness](PRODUCTION_READINESS.md) for the 12 November 2026 live-service check: a hosted API and live Stripe configuration exist, and the sending domain is now verified. Older statements below about missing hosting or unverified email are historical.

This repository supports hosted Supabase Postgres and a private Supabase Storage bucket. The existing Node API remains responsible for accounts, Stripe, ownership, coaching and short-lived video grants. This is not a migration to Supabase Auth or a rewrite into Edge Functions. Vercel's current static deployment alone cannot run the API.

## Owner setup

Zain is handling Supabase and the email service, as requested by the user. These services are owned by Zain’s Vercel team for now; Josh owns the business domain and should own the Stripe business account. Agree collaborator access and any ownership handover before launch. Use account MFA, restrict membership and keep recovery codes privately. No Stripe account, persistent API host or private coaching destination has been provisioned by this setup.

1. Create a hosted Supabase project in the agreed region. Record the region and provider details for the privacy notice. Keep its project reference and credentials out of Git.
2. Use the Connect panel's direct PostgreSQL URL for a persistent IPv6-capable API host, or session pooler for an IPv4-only host. Use verified TLS and the provider's CA configuration. Do not use the transaction pooler for this persistent connection setup. Do not add connection-string `options`; configure the application schema separately.
3. Set `DATABASE_URL` and `DATABASE_SCHEMA=jathleteb_private` on the API host. New network databases use this schema by default. It is created with no PUBLIC schema access. Keep it out of Supabase's exposed Data API schemas, disable the Data API if unused, and do not grant browser `anon`/`authenticated` roles access. No browser database key is needed. A dedicated project/runtime role is recommended; migration ownership and grants must be configured by the operator.
4. Existing network deployments previously used `public`: explicitly retain `DATABASE_SCHEMA=public` until a backed-up, verified migration moves their records. Changing the schema setting does not move data. This repository's local PGlite development data is unchanged. Do not expose a legacy public account schema through Supabase's Data API.
5. Create a **private** Storage bucket, for example `lessons`, with no anonymous/authenticated download/upload policies. Configure the plan's file-size and MIME restrictions for PDF, MP4 and WebM. The API accepts up to `MEDIA_MAX_MB` per file (default 500 MB); set it to the bucket's limit. Supabase recommends resumable uploads above 6 MB; this initial adapter streams standard uploads with a five-minute timeout. Test full-sized real lessons before launch. A resumable coach workflow remains an improvement for unreliable connections.
6. Set server-only `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_MEDIA_BUCKET`. All three are required together. Never add a `VITE_` prefix. The service key bypasses Storage policies, so it must never enter browser bundles, request URLs or logs. Use a project dedicated to this service and rotate exposed credentials.
7. Run one persistent Node 24 API instance using the Dockerfile, same-origin HTTPS and `SERVE_WEBSITE=1`, or keep Vercel and proxy `/api/*` to this host. Configure `APP_ORIGIN`, Resend sender/key, exact trusted proxy CIDRs, ingress upload/time limits and private temporary disk space. The media directory is temporary upload staging in Supabase mode; without Supabase it remains persistent local media storage.
8. With Supabase enabled, use a **new empty media library** or migrate every existing private file to its existing UUID object name before switching. The adapter does not copy local files automatically. Keep the old storage until restored playback is verified. Upload validation still happens in private staging; successful uploads are copied to the bucket before the database media record is committed. Failed/uncertain uploads attempt cleanup; operators must reconcile possible orphan objects after storage outages.

## Provisioned development services — 2 November 2026

> Update, 12 November 2026: this project now backs the [hosted sandbox backend](HOSTED_SANDBOX.md), which also covers the API host and Stripe sandbox described below as outstanding. The database is no longer empty: it holds the sample programmes, one test programme, a coach account and two retained test order records.

Both services were created after the user personally accepted each provider’s Marketplace terms. Both use their **free plans** and are connected to **development only** on the existing `jathleteb-site` Vercel project. Preview/production environment variables and production traffic were not changed. Resource creation and development linking do not deploy the persistent Node API.

| Service  | Resource                                                 | Region                | Current state                            |
| -------- | -------------------------------------------------------- | --------------------- | ---------------------------------------- |
| Supabase | `jathleteb-development` · project `wvxdlwdwgdjkgfycwehl` | London / `eu-west-2`  | Database and private bucket ready        |
| Resend   | `jathleteb-email` · sending domain `jathleteb.com`       | Ireland / `eu-west-1` | Created; domain verification not started |

- [Supabase resource dashboard](https://vercel.com/d/dashboard/integrations/supabase/icfg_e1WjOk416AZuKBDa33obOx4G/resources/store_ye1wFEcrDVhkY6Uo)
- [Resend resource dashboard](https://vercel.com/d/dashboard/integrations/resend/icfg_fqJiXyjgvb4toORTPvRKXUn2/resources/ir_WDIds7jIuaKdIWTA)
- [Client DNS records for email](EMAIL_DNS_SETUP.md)

The empty application schema `jathleteb_private` has been initialized in the real Supabase database through the session pooler on port 5432. The client used `sslmode=verify-full` and the Supabase Root 2021 CA obtained from the [official Supabase CLI source](https://github.com/supabase/cli/blob/8ef9f65b2602a78f12fa7ba5bfefda898069bbc1/apps/cli/src/commands/gen/types/templates/prod-ca-2021.ts). Database and hostname verification succeeded; certificate checking was not disabled. The database contains no application users or courses. `anon` and `authenticated` roles were confirmed to have no usage access to the private schema. This does not claim the provider’s dashboard-level SSL enforcement or account MFA settings were changed.

The `lessons` Storage bucket is private, allows PDF/MP4/WebM and has a **50 MiB per-file limit** for this development setup. Set `MEDIA_MAX_MB=50` on any API host using this bucket so the coach studio refuses larger files before they upload; the bucket would reject them anyway. Real course videos are usually larger than 50 MB, so a paid storage plan with a higher per-file limit, or smaller exports, is needed before Josh uploads final lessons. A disposable synthetic PDF was uploaded through the application’s storage adapter: authenticated range retrieval returned 206, while anonymous and public-path requests were refused. The probe was removed afterward. Full-size course video uploads, capacity and production hosting remain launch checks.

Integration credentials were pulled into the ignored `.platform-data/providers/` directory with owner-only file permissions for setup checks. No secret values belong in Git or public bundles. The downloaded CA is also local; copy it securely to the eventual API host and configure that host’s own `sslrootcert` path rather than reusing a laptop path. Use a dedicated runtime database role before production rather than treating initial provisioning credentials as final runtime permissions.

Resend’s API confirmed the domain and returned its three DNS records. The client owns the domain, but Zain does not yet have DNS access. No DNS records were changed, no verification/password-reset messages were sent, and delivery has not been verified. Sender verification, the production sending identity and actual account-email delivery still need to be completed after DNS access is provided. Stripe sandbox setup, the API host, final teaching content, business policies, backup operations and coach access controls remain outstanding.

## Access checks

Every media GET/HEAD/range request still checks the application session and course entitlement; videos also require the current playback grant. Only then does the API retrieve the private object and stream its bytes. It never returns a Supabase public URL or a transferable signed URL. The adapter verifies the bucket is private, restricts object names and fails closed on provider errors. It forwards only byte-range/length headers; application responses remain private/no-store. This is not DRM and cannot prevent an entitled viewer from recording received content.

## Payment and email rehearsal before launch

Create Stripe **sandbox** prices: £250 one-time for each 12-week programme, £25 one-time for each weekly PDF, £50 one-time for the customised plan, £200 one-time for 4-week coaching and £500 one-time for 12-week coaching (a monthly £200 price is only needed for existing subscribers). Keep coaching separate from courses. Add course Price IDs in coach studio; configure coaching Price IDs, Stripe key/signing secret and synthetic private destination on the API host. Configure Stripe's Customer Portal cancellation/payment-method features. Customer portal sessions use only a server-owned saved customer reference.

Test register → actual verification email → sign-in → each purchase → signed webhook → purchase history → entitled lesson/check-in/WhatsApp access. Exercise delayed payment, retry, cancellation, renewal, failed renewal, refund/dispute, wrong user, password reset and account deletion on the deployed origin. A return URL never grants access. Sandbox adapters and local test emails are not evidence of provider delivery. Keep live payment opt-in off until this rehearsal, final content, prices and policies are approved.

## Backups, restore and operations

Back up the application database schema **and the private Storage objects**. A database backup alone does not contain video/PDF bytes. Use encrypted, access-controlled backups and a documented retention/deletion schedule. Account deletion affects active application records; provider records, WhatsApp conversations and retained backups require their own processes.

Restore into an isolated project/database and private bucket, with live Stripe/email disabled. Restore DB records and their exact media UUID objects; verify counts, passwords/session reset expectations, course/media ownership and range playback before changing traffic. Never restore over production as a test. Record owner, restore date, recovery time, missing objects and the rollback procedure. The local network-Postgres rehearsal is a development check, not a verified Supabase backup service or disaster-recovery promise.

Before paid launch: complete trader/controller name and public business address, final provider/region/retention details, approved purchase/cancellation wording and any required immediate-supply consent/confirmation. Upload Josh's final videos/PDFs, approve coaching support expectations, configure coach/host access controls and account MFA, add uptime/error monitoring, ingress abuse controls and alerts. The application currently uses password-based coach sign-in without an in-app MFA flow; provider-account MFA does not add app-level coach MFA.

## Local verification on 2 November 2026

The reset/conversion regression tests passed against both embedded PGlite and a disposable network PostgreSQL 17 container. A custom-format dump of one synthetic user, three sample courses and twelve lessons was restored into a separate database and those counts matched. Storage adapter tests cover private-bucket enforcement, streamed uploads, range/HEAD delivery and fail-closed provider errors using synthetic responses. This does not prove Supabase credentials, remote TLS, bucket rules, production-scale uploads, email delivery or real Stripe payments. Those still require the owner-created services.

## References

- [Supabase PostgreSQL connections](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Securing the Data API](https://supabase.com/docs/guides/api/securing-your-api)
- [Storage access control](https://supabase.com/docs/guides/storage/security/access-control)
- [Upload methods and resumable recommendation](https://supabase.com/docs/guides/storage/uploads/standard-uploads)
- [Stripe Customer Portal](https://docs.stripe.com/customer-management/integrate-customer-portal)
