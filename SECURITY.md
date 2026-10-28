# Security and deployment boundaries

This is a public static website. Vercel serves generated HTML, JavaScript, CSS, fonts and optimized photographs. There are no application APIs, accounts, session cookies, uploads, database connections or payment handlers. Thinkific and Sellfy handle checkout on their own sites.

## Browser protection

`vercel.json` defines the production content-security policy, framing restrictions, opener/resource isolation, no-referrer policy and restrictions on camera, microphone, geolocation and other unused browser capabilities. Scripts, stylesheets, fonts, images and fetch requests are restricted to this origin. Inline executable scripts, inline event handlers, injected style blocks, plugins, workers, frames and native form navigation are blocked.

The deliberate exception is `style-src-attr 'unsafe-inline'`: React/Motion and the carousel set element styles at runtime. This does not allow inline scripts or arbitrary `<style>` blocks. Main CSS stays in same-origin files so the stylesheet policy can remain strict. The level finder handles its form locally with JavaScript; it sends no training data to a server.

Public frontend code is downloadable and inspectable by design. Minification and disabled source maps do not make secrets safe in a bundle. Never add credentials or privileged operations to client code.

## Location and privacy

Production photographs are exported without EXIF, XMP or IPTC metadata. The build verification rejects future public image exports containing these metadata blocks. No geolocation API, analytics script, social embed or third-party font request is used by the application.

This does not anonymize the photographs: recognizable people and places can still reveal context. Hosting providers still receive network information such as visitor IP addresses; disabling browser geolocation does not hide that information. A visitor following an external social or checkout link enters that provider's own privacy and security boundary.

## Availability and abuse

[Vercel documents automatic platform DDoS mitigation on all plans](https://vercel.com/docs/vercel-firewall/ddos-mitigation). The static architecture avoids application compute and database exhaustion paths. This is not a guarantee against every attack, bandwidth cost or platform outage.

The firewall configuration and attack-status APIs returned `404 / Seawall Config not found` during the audit. The dashboard required sign-in. No custom WAF, managed-bot setting, bypass list or live attack status was confirmed, and no firewall rules were changed. The owner should review [this project's firewall](https://vercel.com/zainalshammari0o-7829s-projects/jathleteb-site/firewall), bot settings and usage alerts before claiming those controls are enabled. Do not add blanket country blocks or aggressive shared-IP limits without evidence of abuse.

If APIs, forms, login, file uploads or server functions are introduced later, add server-side validation, authorization and endpoint-specific abuse controls before deployment. For an active attack, review firewall traffic and use Vercel's documented incident response controls; avoid disabling platform mitigations.

## Maintenance and verification

```sh
npm ci
npm run verify:content
npm run build
npm audit --audit-level=high
```

The build includes the artifact security guard, so Vercel deployments and CI both enforce it. `npm run verify:security` can also check an existing build independently. CI audits all dependencies. GitHub Actions are pinned to verified commit IDs and the checkout does not retain its credential for later build steps. Dependabot is configured to propose npm and GitHub Actions updates weekly; changes require review and are not auto-merged.

Keep the GitHub repository private, protect GitHub and Vercel accounts with MFA, and review access, branch protection, deployment protection and spend alerts. Account MFA and all account-level policies must be verified by the owner; application headers cannot enforce them.

Report suspected vulnerabilities privately to the repository owner. Do not publish credentials, personal data or proof-of-concept attack traffic. Do not load-test production without an agreed test plan and hosting-provider approval.
