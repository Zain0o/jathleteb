# Security and deployment boundaries

The live `main` release remains a static website. **This feature branch introduces a new account, learning, upload and payment backend and is not certified by the earlier static-site audit.** Vercel branch previews serve only static assets and a clearly labelled sample workspace. Persistent account flows require the separate Node API described in [the platform setup guide](docs/COURSE_PLATFORM.md).

## Course platform boundaries

The Node API uses opaque, hashed, seven-day database sessions in HttpOnly/SameSite cookies (Secure and `__Host-` prefixed in production); exact Origin plus per-session CSRF validation protects mutations. Scrypt hashes passwords. Single-use, expiring verification/reset tokens are hashed; password reset revokes sessions. PostgreSQL is accessible only to the server. Enrolments, student ownership, coach roles and private media access are checked server-side. SQL values are parameterised and payloads validated. Auth and API routes are rate limited; only explicitly configured proxy CIDRs are trusted. Coach mutations record actor/method/route without private bodies.

Stripe Checkout uses a server-stored Price ID, not a browser-supplied price. Only verified signed payment events grant access; event handling and enrolment changes are transactional and idempotent. Samples have a separate free-enrolment path. Full refunds and disputes revoke access. Live keys require an explicit opt-in; real Stripe payments and email delivery remain unverified. Development-only Supabase provisioning is recorded in [the setup guide](docs/SUPABASE_SETUP.md). Uploaded PDFs are attachments; video files stream through authenticated, enrolment-checked routes. Private media never enters `dist`.

Billing operations and account deletion share a PostgreSQL account-row lock with `NOWAIT`: overlapping requests fail with a safe retryable response rather than holding pool connections while waiting on a provider call. Network database connections also have a two-second lock timeout and a fifteen-second statement timeout. These bound SQL waits, not external provider calls or total transaction duration. Recovery operations lock the account before consuming tokens to avoid conflicting lock order. Real PostgreSQL concurrency regressions run in a disposable service through local Dagger; ingress controls and distributed abuse limits remain separate requirements.

Local PGlite data and media are ignored by Git, Vercel and Docker build context. Do not use ephemeral serverless disks for accounts or uploaded lessons. Production startup requires PostgreSQL, HTTPS origin and email configuration. Sample/demo UI state confers no server permissions. Before public account rollout, verify deployed provider services, backups/restore, operational monitoring, privacy/retention and business policies, coach access/MFA and abuse controls. Horizontal scaling additionally requires distributed limits and shared object storage. These remain launch gates. The API introduces resource-exhaustion paths beyond the static site; application rate limits do not replace ingress controls or capacity validation.

## Browser protection

`vercel.json` defines the production content-security policy, framing restrictions, opener/resource isolation, no-referrer policy and restrictions on camera, microphone, geolocation and other unused browser capabilities. Scripts, stylesheets, fonts, images and fetch requests are restricted to this origin. Inline executable scripts, inline event handlers, injected style blocks, plugins, workers, frames and native form navigation are blocked.

The deliberate exception is `style-src-attr 'unsafe-inline'`: React/Motion and the carousel set element styles at runtime. This does not allow inline scripts or arbitrary `<style>` blocks. Main CSS stays in same-origin files so the stylesheet policy can remain strict. The level finder handles its form locally with JavaScript; it sends no training data to a server.

Public frontend code is downloadable and inspectable by design. Minification and disabled source maps do not make secrets safe in a bundle. Never add credentials or privileged operations to client code.

## Location and privacy

Production photographs are exported without EXIF, XMP or IPTC metadata. The build verification rejects future public image exports containing these metadata blocks. No geolocation API, social embed or third-party font request is used by the application. The only analytics is cookieless Vercel Web Analytics on the homepage and the terms, privacy and copyright pages, served from the same origin; it counts page views in aggregate only and does not build personal profiles.

This does not anonymize the photographs: recognizable people and places can still reveal context. Hosting providers still receive network information such as visitor IP addresses; disabling browser geolocation does not hide that information. A visitor following an external social or checkout link enters that provider's own privacy and security boundary.

## Availability and abuse

[Vercel documents automatic platform DDoS mitigation on all plans](https://vercel.com/docs/vercel-firewall/ddos-mitigation). The static architecture avoids application compute and database exhaustion paths. This is not a guarantee against every attack, bandwidth cost or platform outage.

The firewall configuration and attack-status APIs returned `404 / Seawall Config not found` during the audit. The dashboard required sign-in. No custom WAF, managed-bot setting, bypass list or live attack status was confirmed, and no firewall rules were changed. The owner should review [this project's firewall](https://vercel.com/zainalshammari0o-7829s-projects/jathleteb-site/firewall), bot settings and usage alerts before claiming those controls are enabled. Do not add blanket country blocks or aggressive shared-IP limits without evidence of abuse.

The feature-branch API adds validation, authorisation and endpoint rate limits, but its ingress and capacity controls still need verification on the chosen backend host. For an active attack, review firewall traffic and use the hosting provider's documented incident response controls; avoid disabling platform mitigations.

## Maintenance and verification

```sh
npm ci
npm run verify:content
npm run build
npm audit --audit-level=high
```

The build includes the artifact security guard, so Vercel deployments and CI both enforce it. `npm run verify:security` can also check an existing build independently. CI audits all dependencies. GitHub Actions are pinned to verified commit IDs and the checkout does not retain its credential for later build steps. Dependabot is configured to propose npm and GitHub Actions updates weekly; changes require review and are not auto-merged.

Keep the GitHub repository private, protect GitHub and Vercel accounts with MFA, and review access, branch protection, deployment protection and spend alerts. Account MFA and all account-level policies must be verified by the owner; application headers cannot enforce them.

The `@fastify/static` dependency has a scoped `glob` override while its upstream dependency range remains on version 13. The lockfile resolves patched `glob` 14.0.3 and `minimatch` 11.0.4, addressing [the glob cancellation advisory](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) and [the minimatch amplification advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249). Static delivery, HEAD responses, hidden files and traversal rejection are tested in both wildcard and precomputed-glob modes. Reassess the override when the plugin adopts patched dependencies; do not downgrade the Fastify plugin across incompatible major versions merely to silence an audit.

Report suspected vulnerabilities privately to the repository owner. Do not publish credentials, personal data or proof-of-concept attack traffic. Do not load-test production without an agreed test plan and hosting-provider approval.
