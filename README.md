# JATHLETEB

A calisthenics athlete and coaching website for Josh, built with React, TypeScript, Vite and Motion. The site uses original photos and six verified programme destinations from [Josh's Linktree](https://linktr.ee/jathleteb).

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

## Edit

- Product links, prices context, entry requirements, social channels and FAQ: `src/data.ts` and `src/components/Programmes.tsx`.
- Page sections: `src/App.tsx`.
- Type, palette, responsive layouts and motion: `src/styles.css`.
- Header, mobile navigation and theme preference: `src/components/Header.tsx`.
- Asset source information and biography evidence: `docs/RESEARCH.md` and `research/linktree.json`.
- Skill selection and the design specification: `docs/SKILLS.md`, `docs/DESIGN.md`.

Purchases open the existing Thinkific/Sellfy stores. The level finder maps current clean reps to the published coaching thresholds; PDF requirements are displayed separately. It stores no training data. Only the theme preference is saved in local storage. There are no analytics trackers or embedded social widgets.

## Local archive

`accumulated/` contains the 501 MB collected skills and plugins archive and remains local. It is ignored by Git and Vercel. `research/skills-catalog.json` indexes all 564 skill files (432 distinct declared names). Archived plugins are reference material, not website dependencies. The private client repository includes source, optimized media, research and documentation.

Design mockups and raw downloaded images stay local under ignored `design/` and `research/raw/`. Build and deployment never need them. To refresh the research, retrieve the public Linktree HTML into `/tmp/jathleteb-linktree.html` then run `node scripts/research.mjs`. Research refresh is an explicit maintenance task and is not run during installation or deployment.
