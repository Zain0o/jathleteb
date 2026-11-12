# Course platform branch

This branch adds an original JATHLETEB student and coach application at `/learn`. It uses LearnHouse as a product reference, not as copied code or an Enterprise dependency. The existing live site and `V1-WEBSITE` snapshot are separate from this branch.

## Run locally

Run `npm ci`, then start `npm run dev:api` and `npm run dev` in separate terminals. Open `http://127.0.0.1:5173/learn` for real local account creation, or `/learn/demo` for an explicitly fictional, in-memory sample workspace. Local accounts, lessons, enrolments and training records persist in the ignored `.platform-data/` directory. Demo changes do not persist or reach Josh.

Local email verification and reset links appear in the interface; no email is sent. This behaviour is permitted only for non-production loopback origins. The backend has no default admin/password. Stop the local API before running `npm run coach:create` with `COACH_EMAIL`, `COACH_NAME` and a unique `COACH_PASSWORD` (minimum 16 characters) supplied securely through the environment; restart the API, sign in, and visit `/learn/admin`. Do not put credentials in shell history or Git.

## Implemented flows

- Register, sign in/out, verify email, resend verification, reset password, update profile. Reset tokens are single-use and password reset revokes sessions.
- Public programme catalogue, server-authorised enrolments, ordered lessons, completion/uncompletion and dashboard totals. Samples are labelled and free; paid programmes cannot use the sample enrolment route.
- Video completion saves progress before opening and attempting playback of the next lesson. Replays do not toggle completion off. A blocked autoplay request has a tap-to-play fallback; text-only lessons open for reading and the final lesson ends the sequence.
- The dashboard resumes where the learner stopped: its outline carries per-lesson completion, "Your next session" lists the next unfinished lessons, and a programme opened without a chosen lesson starts at the first unfinished one. Each workspace view sets its own document title.
- Workout days, skill-record days and check-in weeks leave the API as `YYYY-MM-DD` text and are displayed as written, so neither database adapter nor a server/viewer time zone can shift a calendar day. The weekly target compares those dates with the viewer's local week.
- The check-in page shows coaching plans instead of a form when the account has no confirmed coaching payment. This is a display hint only; `/api/checkins` still verifies the current payment on every submission.
- Returning from Stripe Checkout shows a status banner at the top of the account page. The return address names the order, so the banner reports on exactly that payment: it polls for about 40 seconds and, once the signed webhook has confirmed it, links to the unlocked programme or to check-ins; a failed or reversed payment is reported as such. The return parameters are removed from the address after being read, and the return URL still grants nothing by itself. Purchase history shows the programme title.
- Each programme has a confirmed reset control; the Progress page also offers a confirmed reset of all course completion marks. Purchases, enrolments, workouts, skill records and coaching messages are preserved. The owner-scoped, CSRF-protected `/api/progress/reset` route serialises reset and completion writes with a user-row lock and increments a progress revision, so a stale playback session cannot restore completion after reset. Migration `0004-progress-reset` upgrades existing users without deleting records. Programme responses return `progressRevision`; completion writes include that revision. Pre-reset requests with an old revision are refused with HTTP 412 and instruct the learner to reload.
- Private lesson videos and PDF downloads. Coach uploads are restricted to PDF/MP4/WebM, checked for file signatures, limited to 500 MB, stored with generated names outside public output, and delivered only after an enrolment/coach check. Video streaming supports byte ranges through the static delivery helper.
- Student workout entries with multiple exercises, sets and reps; owned deletion; dated skill records; weekly check-ins; private coach feedback.
- Coach programme creation/editing/publication, lesson editing, media library, student progress summary, suspension/resumption of existing enrolments, purchase status and check-in responses. Coach mutations have a body-free audit trail.
- Server-created Stripe Checkout sessions using stored Price IDs, signed raw-body webhooks, idempotent events, delayed-payment handling, and access revocation on full refund/dispute. A return URL never grants access. Card details never pass through this app.

## Test payments

No Stripe account/key has been connected and no actual Stripe Checkout payment has been performed. Automated tests use a local Checkout adapter and Stripe's real signature verification helper. They prove the application's access/webhook rules, not a live provider connection.

To connect a Stripe sandbox, set server-only `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`; create a test Price in Stripe, add its ID to a non-sample programme in the coach studio, and forward Stripe test events to `/api/stripe/webhook`. Subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded` and `charge.dispute.created`. Test purchase, delayed payment, retries, expiry, full refund, dispute, and the exact deployed HTTPS return URLs before enabling sales. Hosted Checkout returns customers to JATHLETEB; there is no Thinkific/Sellfy fulfilment dependency in the new app.

Live Stripe keys are refused unless `ALLOW_LIVE_PAYMENTS=1` is separately set. This opt-in is not a substitute for release verification.

## Hosting and production boundaries

Private online-coaching WhatsApp access now has a separate server-authorised payment gate and coaching Checkout endpoint. It is independent of course enrolments and remains unavailable in the public/sample preview. See [WhatsApp access security](WHATSAPP_ACCESS_SECURITY.md) for configuration, payment/revocation rules, tests and sharing limitations.

Vercel branch deployments contain the static marketing site and interactive sample workspace. They do **not** host the persistent Node API in this implementation. Accounts/coach changes on an unconnected Vercel preview fail with an explanatory message. Use the local API to exercise persistent flows. A separate sandbox-only hosted copy with the API is described in [hosted sandbox backend](HOSTED_SANDBOX.md).

For a full hosted platform, provision a persistent Node 24 host, PostgreSQL and a private media volume, then route the website and `/api/*` through the same HTTPS origin. `SERVE_WEBSITE=1` lets the Node host serve the built website and learning routes itself. Alternatively keep Vercel for frontend assets and configure a same-origin reverse proxy for the API after the host is available. Never run PGlite or private uploads on ephemeral Vercel storage. Configure `APP_ORIGIN` to the exact HTTPS origin without a trailing slash, `DATABASE_URL`, `MEDIA_DIRECTORY`, `RESEND_API_KEY` and `MAIL_FROM`. Production refuses to boot without HTTPS, PostgreSQL and configured account email. Confirm sender ownership/delivery separately.

The Dockerfile builds/tests the application and runs it as a non-root user. Mount a persistent writable private media volume and use managed Postgres with TLS. Database TLS must be specified with the provider's connection string/certificate settings; the application does not disable certificate verification. Bootstrap the coach through the one-time environment-based command. Never expose the database to browser clients.

This first implementation targets one backend instance with PostgreSQL and one persistent media volume. Before horizontal scaling, use shared object storage with signed/range-capable delivery, distributed rate-limit storage and multiple-instance tests. Authentication/session/ownership authority lives in PostgreSQL; it does not depend on browser storage. Configure only the exact trusted proxy CIDRs, TLS termination and WAF at the chosen ingress; do not enable blanket proxy trust.

Before real students or sales: supply and approve Josh's actual course videos, PDFs and programme prices; deploy/verify the backend, private storage, backups and restore; connect and test Stripe and email; review business terms, refunds, privacy, retention/export/deletion processes and coaching support expectations; establish coach MFA/access controls, monitoring, ingress abuse protection and operational runbooks. The previous static-site audit does not certify this new account/payment backend. These are launch gates, not claims that platform accounts are already configured.

## Checks

`npm run check`, `npm run test:platform`, `npm run verify:content`, `npm run build`, `npm audit --audit-level=high`. The build's artifact guard continues to exclude secrets, private/source files and image location metadata. Most backend tests use PGlite; local Dagger also runs a disposable PostgreSQL 17 service for concurrent billing, recovery-token locking and database deadline checks. The delayed-session sign-in regression runs separately with `npm run test:session-ui` against a local frontend. See [local checks](LOCAL_CHECKS.md). None of these connect to the production database or verify its TLS configuration.

## Release hardening and Supabase

See [Supabase setup](SUPABASE_SETUP.md) for the private database/storage integration, same-origin API hosting, migration boundaries, provider rehearsal and backup/restore launch gates. Supabase and Resend development resources are now provisioned; see the setup guide for their verified state. Resend domain verification and delivery, Stripe and the persistent API host remain outstanding. Supabase Auth is not installed; application account/session authority remains in the Node API and PostgreSQL.

Login session issuance rechecks the verified password hash under an account-row lock shared with password reset/deletion. Sample-to-paid updates serialize with free enrolment, revoke sample-source access, and enforce source checks on catalogue, dashboard, lesson, media and purchase paths. Course coaching flags are retained only for compatibility; they do not grant paid personal coaching. Check-ins use the same current Stripe-confirmed coaching entitlement as private support. Recurring checkout rechecks every known monthly subscription, including refunded/revoked records, and refuses duplicates until Stripe confirms a terminal state.

The catalogue/account now show separate coaching plans, purchase history and Stripe Customer Portal actions. Unconnected/sample previews do not permit payment. Portal requests require verified ownership, session/CSRF/origin validation and a server-owned customer reference. Purchase history reports recorded payment state; current coaching eligibility is rechecked when used.

Delayed monthly-payment failures retain subscription/customer identity without granting coaching access. Duplicate purchase and billing management reconcile older completed Checkout sessions whose references were missing; deletion also resolves failed monthly checkouts and cancels their subscriptions before erasing the account. A failed payment does not prove the recurring subscription ended.
