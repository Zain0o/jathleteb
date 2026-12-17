# Hosted sandbox backend

> Historical rehearsal record. Current live-service and email-domain findings are in [production readiness](PRODUCTION_READINESS.md), checked 12 November 2026. The email-verification limits below describe the original sandbox setup and do not describe the current live-checkout sender.

A hosted copy of the full platform (website, learning workspace and API on one origin) was set up on 12 November 2026 for rehearsal. It takes **Stripe sandbox payments only**. The rehearsal did not change the public site or the static Vercel preview. The address is unlisted, not access-controlled: anyone who has it can reach the sign-in pages and the published test programme.

| Piece           | Where                                                                                               | Notes                                                                                      |
| --------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Website and API | Render web service `jathleteb-platform`, free plan, Frankfurt, built from the repository Dockerfile | https://jathleteb-platform.onrender.com · redeploys on every `feature-course-branch` merge |
| Database        | Supabase `jathleteb-development`, London, schema `jathleteb_private`                                | Session pooler, `sslmode=verify-full` with the Supabase CA as a Render secret file         |
| Private media   | Supabase Storage bucket `lessons` (private, 50 MiB per file)                                        | Delivered only through the API's entitlement checks                                        |
| Payments        | Stripe sandbox for JathleteB LTD, with a webhook endpoint pointing at the Render origin             | Live keys are refused; `ALLOW_LIVE_PAYMENTS=0`                                             |
| Account email   | Resend with the `onboarding@resend.dev` test sender                                                 | Delivers only to the Resend account owner until `jathleteb.com` is verified                |

All credentials are Render environment settings or ignored local files. None are in Git, the built website or this document. The private coaching WhatsApp destination is one of those server-only settings.

## Exact-origin allowlist for proxied state-changing requests

`APP_ORIGIN` remains the primary allowed origin. `ALLOWED_ORIGINS` is an optional comma-separated list of additional exact origins (scheme://host[:port], no wildcard, path or trailing slash; HTTPS in production), off by default. It exists so a site on another origin that proxies `/api/*` to the API, such as `https://jathleteb-site.vercel.app` proxied to the Render origin, can sign in and register. Requests with an unlisted or missing `Origin` still receive 403, and CSRF and `Sec-Fetch-Site` checks are unchanged.

## What was verified on the hosted origin

Run on 12 November 2026 against `https://jathleteb-platform.onrender.com` with phone-sized WebKit and Chromium browsers, Stripe-hosted Checkout, the standard test card and Stripe's real signed webhooks. 28 checks passed:

- Signed-out requests to the dashboard, coach studio, both checkouts and the WhatsApp route return 401. A request from another origin, a forged webhook signature, and requests for `.env`, server source, `package.json` and `.git` are refused.
- An unverified account cannot start a purchase; a student cannot use the coach studio API; paid lessons, check-ins and the WhatsApp link are refused before payment, with or without forged parameters or a missing CSRF token.
- A £250 course purchase and a £500 12-week coaching purchase were each confirmed by webhook on the account page and unlocked the right access. Refunding each one revoked it again. The test accounts were then deleted through the application.
- Responses carry the restrictive content-security policy, `nosniff`, frame denial and no-referrer headers from the application, plus HSTS. Plain HTTP redirects to HTTPS at Render's edge, which another host would need to provide itself.

Test accounts used Resend's `delivered@resend.dev` address and were marked verified directly in the database, because real verification email cannot reach arbitrary inboxes yet. That shortcut is a test set-up step, not an application path.

One published programme, "Sandbox test programme", remains so that wallet payments can be tried on real phones. Two refunded order records from the run remain, detached from any account, as account deletion retains payment records by design. They still hold Stripe session and payment identifiers.

## Known limits of this setup

These limits describe the November rehearsal. The [launch checklist](LAUNCH_CHECKLIST.md#client-ips-and-rate-limits) covers current proxy settings and the separate Stripe rate limit. Verify the deployed configuration before launch.

- **The free host sleeps** after about 15 minutes without traffic. The first request then takes up to a minute, and a Stripe webhook arriving during sleep is delayed until Stripe retries.
- **Email reaches only the Resend account owner** until the [DNS records for `jathleteb.com`](EMAIL_DNS_SETUP.md) are added and the sender is switched to that domain. Until then nobody else can verify an account, so nobody else can buy.
- **Rate limits are partly shared between visitors.** Only Render's private proxy ranges are trusted (`TRUSTED_PROXY_CIDR`), so address-keyed limits use the shared edge address in front of them. Sign-in now counts failed attempts per account (keyed on a hash of the normalised email, 12 failures per 15 minutes; successful sign-ins do not count), so failed attempts against one account do not lock out other accounts. A looser per-address cap (40 sign-in requests per 15 minutes) remains as a backstop against one client spraying many accounts. Other auth routes and API limits are still keyed on the shared edge address, so heavy traffic could still cause Stripe webhooks to be answered with 429 until Stripe retries. Forwarded-address headers sent by a client were confirmed not to change the address key, so limits cannot be dodged by spoofing. The trusted ranges are `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16` and `100.64.0.0/10`. Per-visitor limits need an ingress whose forwarding chain can be trusted end to end.
- **Region:** the API runs in Frankfurt and the database in London. Record both in the privacy notice before launch.
- **No backups** on the free database plan, and it pauses after about a week without use. It was found paused on 12 November and restored by the owner.
- **Coach sign-in:** the only coach account is the temporary one used for the run; its random password was discarded. Create the real coach login with `npm run coach:create` against the hosted database before use.
- **Not rehearsed on the hosted origin:** the legacy monthly subscription, renewals and failed renewals, cancellation and the Customer Portal, disputes, delayed payments, password reset and real verification email. The subscription, duplicate-subscription refusal and portal were exercised locally against the same sandbox; the rest of the deployed-origin rehearsal in [Supabase setup](SUPABASE_SETUP.md) is still to do.
- Apple Pay and Google Pay were not completed. The Apple Pay button renders on the sandbox Checkout page in iOS Simulator Safari; Google Pay is enabled in the sandbox only.

Before real sales: an always-on host, verified email, the live Stripe account configured to match the sandbox (prices, webhook endpoint, wallets, Customer Portal) with the explicit live-payment opt-in, a paid database plan with tested backups of both the database and the Storage objects, Josh's final content, coach access controls, monitoring and ingress abuse controls, and the trader details and purchase, cancellation and privacy wording described under "Before paid launch" in [Supabase setup](SUPABASE_SETUP.md) and in [SECURITY.md](../SECURITY.md).
