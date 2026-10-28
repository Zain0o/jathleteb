# JATHLETEB

A calisthenics athlete and coaching website for Josh, built with React, TypeScript, Vite and Motion. The site uses original photos and six verified programme destinations from [Josh's Linktree](https://linktr.ee/jathleteb).

Live website: https://jathleteb-site.vercel.app/  
Private repository: https://github.com/Zain0o/jathleteb  
Vercel project: `jathleteb-site`. Pushes to `main` deploy through the connected GitHub integration.

## Run locally

```sh
npm ci
npm run dev
```

## Validate and build

```sh
npm run check
npm run verify:content
npm run build
npm run preview
```

Node 24 is used on Vercel. `dist/` is the static deployment output. No runtime secrets or API keys are required.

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

Purchases open the existing Thinkific/Sellfy stores. The level finder maps current clean reps to the published coaching thresholds; PDF requirements are displayed separately. It stores no training data. The site uses a dark-only design and does not store preferences. There are no analytics trackers or embedded social widgets.

## Local archive

`accumulated/` contains the 501 MB collected skills and plugins archive and remains local. It is ignored by Git and Vercel. `research/skills-catalog.json` indexes all 564 skill files (432 distinct declared names). Archived plugins are reference material, not website dependencies. The private client repository includes source, optimized media, research and documentation.

Design mockups and raw downloaded images stay local under ignored `design/` and `research/raw/`. Build and deployment never need them. To refresh the research, retrieve the public Linktree HTML into `/tmp/jathleteb-linktree.html` then run `node scripts/research.mjs`. Research refresh is an explicit maintenance task and is not run during installation or deployment.
