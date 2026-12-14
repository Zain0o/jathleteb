# Project review rules: JathleteB

JathleteB is a calisthenics coaching platform (Vite + React front end, Node server on Render, Supabase, Stripe in test mode only). `AGENTS.md` is included after this file.

## Blockers

- **payments**: anything that enables or prepares live Stripe: `sk_live_`, `pk_live_`, `rk_live_` or `whsec_` values, `livemode: true`, removing or weakening a test-mode guard or assertion, switching price or product IDs to live ones, live webhook endpoints, or a flag that turns on live checkout.
- **rule**: user-visible copy that advertises AI or Groq ("AI-powered", "AI coach", "powered by Groq", "GPT"). Server code may use an assistant internally; the product must not market it.
- **rule**: new code that contacts the coach or any third party automatically (email, WhatsApp, SMS, webhooks to outside services) without an explicit, reviewed configuration switch that defaults to off.
- **rule**: changes aimed at production Supabase, Render or DNS settings (production URLs or project refs, `render.yaml` production services, `vercel.json` production domains) without a note that Zain approved them.
- **data-loss**: a migration or script that drops, truncates or rewrites user, plan or payment data without a backup step.
- **security**: Supabase row-level security disabled or loosened, a service-role key reachable from the browser (`VITE_` variables), auth or MFA checks bypassed, `scripts/verify-security.mjs` weakened.
- **tests**: removing or skipping the required gates: the platform test suite, `npm run check:guide-bundle`, `npm run test:postgres`.

## Path instructions

| Path                                 | Check                                                                                                                |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `server/**`                          | Authorisation on every route, input validation, idempotent Stripe webhook handling in test mode, no secrets in logs. |
| `src/**`                             | No AI or Groq marketing copy; accessible forms and buttons; no secrets in client code.                               |
| `supabase/**`, migrations            | RLS kept, reversible migrations, no destructive change without backup.                                               |
| `scripts/**`, `.github/workflows/**` | No weakened checks; Dagger stays local (no Actions Dagger runner).                                                   |
