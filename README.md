# JATHLETEB

A calisthenics website and original course-platform preview for Josh, built with React, TypeScript, Vite and Motion. Original photos and published programme context come from [Josh's Linktree](https://linktr.ee/jathleteb).

**`feature-course-branch`:** see [Course platform setup and boundaries](docs/COURSE_PLATFORM.md). `/learn/demo` is an interactive sample workspace that opens even when the account service is slow or unavailable; its changes reset on reload, its lessons have no video/PDF content and its check-ins never reach Josh. `/learn` uses the persistent local API. Production still runs the separate `main` release. Stripe is configured on the hosted Render services (sandbox and live-checkout, see [production operations](docs/PRODUCTION_OPERATIONS.md)), but no real card payment has been taken and public sales are not launched. Final teaching content has not been connected.

Live website: https://jathleteb-site.vercel.app/  
Private repository: https://github.com/Zain0o/jathleteb  
Vercel project: `jathleteb-site`. Pushes to `main` deploy through the connected GitHub integration.

Hosted database/media setup and provisioned development services: [Supabase integration](docs/SUPABASE_SETUP.md). The Resend sender is awaiting [client DNS records](docs/EMAIL_DNS_SETUP.md). A sandbox-only hosted copy of the platform runs on Render: [hosted sandbox backend](docs/HOSTED_SANDBOX.md).

## Run locally

```sh
npm ci
npm run dev
# In a second terminal, for persistent learning/account flows:
npm run dev:api
```

## Validate and build

```sh
npm run check
npm run verify:content
npm run test:platform
npm run build
npm run preview
```

Node 24 is used on Vercel. `dist/` is the static deployment output. The static preview requires no secrets; the full hosted account/payment platform requires the separately configured backend described in `docs/COURSE_PLATFORM.md`.

The build pre-renders the homepage and a branded `404.html`, then hydrates the interactive controls. Vercel serves the latter for unknown URLs with HTTP 404. Hero images have responsive AVIF variants. The eight-photo React Bits FlexCarousel loads near the training section and falls back to a native gallery for reduced motion or unavailable WebGL. Its attribution and license are retained beside the component source.

Production uses a restrictive content-security policy and same-origin stylesheet files. Security boundaries, the element-style exception required by animation, platform DDoS coverage and remaining account/firewall checks are documented in `SECURITY.md`. The build enforces artifact and metadata checks; `npm run verify:security` can verify an existing build independently. CI audits all dependencies at high severity or above.

For private-repository deployments, GitHub must attribute the commit author to the Vercel-connected account. This checkout uses the authenticated GitHub account's ID-based noreply email in repository-local Git configuration. No global Git identity settings are changed.

## Edit

- Product links, prices context, entry requirements, social channels and FAQ: `src/data.ts` and `src/components/Programmes.tsx`.
- Page sections: `src/App.tsx`.
- Type, palette and base responsive layouts: `src/styles.css`; entrance, carousel, social icons and 404 styling: `src/experience.css`.
- Header and mobile navigation: `src/components/Header.tsx`.
- Phone menu control, numbered panel and responsive menu motion: `src/mobile-menu.css`.
- Training gallery and native fallback: `src/components/TrainingCarousel.tsx` and `src/components/react-bits/`.
- Social icons and missing-page content: `src/components/SocialLinks.tsx` and `src/components/NotFound.tsx`.
- Asset source information and biography evidence: `docs/RESEARCH.md` and `research/linktree.json`.
- Skill selection and the design specification: `docs/SKILLS.md`, `docs/DESIGN.md`.

This branch routes programme actions into the JATHLETEB learning preview. Published prices and programme details remain reference content; sample lessons are not Josh's final paid instruction. The level finder maps clean reps to published coaching thresholds and stores nothing. The learning API stores only records the signed-in student submits. The site uses a dark-only design and no social embeds. The homepage and the terms, privacy and copyright pages use cookieless Vercel Web Analytics, which counts page views in aggregate only and does not build personal profiles.

## Local archive

`accumulated/` contains the 501 MB collected skills and plugins archive and remains local. It is ignored by Git and Vercel. `research/skills-catalog.json` indexes all 564 skill files (432 distinct declared names). Archived plugins are reference material, not website dependencies. The private client repository includes source, optimized media, research and documentation.

Design mockups and raw downloaded images stay local under ignored `design/` and `research/raw/`. Build and deployment never need them. To refresh the research, retrieve the public Linktree HTML into `/tmp/jathleteb-linktree.html` then run `node scripts/research.mjs`. Research refresh is an explicit maintenance task and is not run during installation or deployment.
