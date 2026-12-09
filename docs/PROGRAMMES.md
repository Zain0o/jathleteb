# 12-week programmes

Josh's ten final 12-week programmes (Drive folder, confirmed final on 6 December 2026) are imported as structured, server-only content and linked to paid courses.

## Variants

| Level        | 3 days                 | 5 days                 |
| ------------ | ---------------------- | ---------------------- |
| Beginner     | Bodyweight             | Bodyweight             |
| Intermediate | Bodyweight or weighted | Bodyweight or weighted |
| Advanced     | Bodyweight or weighted | Bodyweight or weighted |

Beginner is bodyweight only. Weighted versions use only weighted dips, pull-ups and squats; the content tests enforce both rules.

## How it works

- `server/programmes/<level>-<days>-day-<bodyweight|weighted>.json` holds each programme: weekly overview, "how to use this plan" guidance, and phases (weeks 1–5, 6, 7–11, 12) → days → tables → exercises with sets × reps and rest. Every file is validated against a strict schema at startup and must cover weeks 1–12 contiguously.
- Migration `0012-programme-catalogue` adds `courses.programme_key` and inserts the ten variants as **unpublished, unpriced** courses. A database constraint and the Coach Studio route stop a programme course from being made a free sample.
- `/api/courses` shows only the variant (level, days, weighted) for published programmes. `/api/courses/:id` returns the sessions only after the existing enrolment check: a paid (`stripe`) enrolment that is active, or a coach. Refund/dispute revocation therefore removes access too. The content never enters the public website build.
- Customers pick a week (1–12) from a drop-down, then a day, then an exercise. The address keeps the place (`?week=6&day=Friday&exercise=0-1`). Each exercise page has a video placeholder until Josh supplies technique videos (`TODO(Josh)` in `ProgrammeView.tsx`).
- Lessons attached to a programme course still work: PDFs appear under "Guides and downloads", and other lessons open through "Open lessons".

## Before publishing a programme

1. Create a Stripe Price for the £250 12-week programme (test mode first) and add its ID to each programme course in Coach Studio.
2. Upload the matching level programme guide and the nutrition guide as lesson PDFs.
3. Publish. Checkout uses the existing course purchase flow and consent wording until the per-product refund terms are implemented.

## Re-importing after Josh changes a PDF

Install Poppler (`brew install poppler`), download the Drive folder, then run:

```sh
node scripts/import-programmes.mjs "<folder with the final PDFs>"
```

The importer refuses to write output unless every word of each 12-week PDF (except page furniture) appears in the structured result. It also refreshes the three £25 weekly routines in `server/programme-sources/` that the coach plan review uses as drafting sources. Review the diff, run `npm run test:platform` and `npm run test:programme-ui`, and ship it as a normal change.

## Open questions for Josh

- The final level guides list muscle-ups as Beginner 0 and Intermediate 1–5, while the 4 December answers said Intermediate 0–5. Placement still sends a customer to Josh when the 0 muscle-up reading would change their level.
- Technique videos, exercise swaps and warm-ups are still to come.
