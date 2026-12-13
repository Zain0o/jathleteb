# Jathleteb research

Checked 27 October 2026. Original Linktree: https://linktr.ee/jathleteb

Client clarification, 29 October 2026: the supplied poster describes a separate personalised online coaching service with pricing since superseded by the [4- and 12-week blocks](COACHING_BLOCKS.md). It does not replace the Beginner, Intermediate and Advanced courses; the client confirmed keeping each course at £250. See [client brand and coaching information](CLIENT_BRAND_AND_COACHING.md). The original research below retains the older product terminology as dated evidence.

## Verified first-party information

Josh calls himself a calisthenics athlete and trainer. In the instructor biography repeated on all three Thinkific course pages, he says his passion for training began young and that he is sharing the knowledge gained through training. This is the basis for the site's biography.

The Linktree links to three 12-week coaching programmes, all £250, and three basic downloadable programmes, all starting at £25. All six product pages returned HTTP 200 when crawled. The public Thinkific copy states that coaching includes structured progression, video demonstrations for every exercise, a nutrition guide and weekly check-ups.

| Coaching level | Published entry requirements      | Curriculum             |
| -------------- | --------------------------------- | ---------------------- |
| Beginner       | None                              | 8 chapters, 33 lessons |
| Intermediate   | 8 pull-ups, 15 dips, 30 push-ups  | 7 chapters, 32 lessons |
| Advanced       | 20 pull-ups, 30 dips, 50 push-ups | 7 chapters, 30 lessons |

The PDF descriptions use different indicators: intermediate says 8-10 clean pull-ups and 20-30 clean dips; advanced says 15-20 clean pull-ups, a muscle-up, and 30+ dips. The website must keep the PDF and coaching criteria distinct. The advanced PDF primarily targets strength, endurance and muscle rather than skills.

## Product sources

- Beginner coaching: https://jathlete-b-site-6dbc.thinkific.com/courses/copy-of-beginner-12-week-calisthenics-programme-1
- Intermediate coaching: https://jathlete-b-site-6dbc.thinkific.com/courses/copy-of-intermediate-12-week-calisthenics-programme-1
- Advanced coaching: https://jathlete-b-site-6dbc.thinkific.com/courses/ai-placeholder-1
- Beginner PDF: https://jathleteb.sellfy.store/p/beginner-calisthenics-plan/
- Intermediate PDF: https://jathleteb.sellfy.store/p/intermediate-calisthenics-programme/
- Advanced PDF: https://jathleteb.sellfy.store/p/advanced-calisthenics-programme/

The unusual `ai-placeholder-1` slug is the actual advanced programme linked by Josh. Preserve it until the client changes the source.

## Public channels

- Instagram: https://www.instagram.com/jathleteb/
- TikTok: https://www.tiktok.com/@jathleteb
- YouTube: https://www.youtube.com/@jathleteb
- Business email surfaced in indexed profile biographies: jathleteb@gmail.com. Verify directly with the client before a campaign.

Instagram and TikTok direct pages returned shells to the crawler, so full post history and current statistics could not be independently extracted. YouTube returned a channel page. Secondary discovery lists identify Josh as UK-based, but audience counts and ages vary and are excluded from the website. Company search surfaced a possible Joshua Ballard connection; that is a lead, not a verified personal biography, and is excluded.

## Media provenance

All production athlete photographs were downloaded from image URLs published on Josh's Linktree or linked Thinkific courses. `research/linktree.json` records original thumbnail URLs. `public/images/training-wide.jpg` came from the advanced course at https://s3.amazonaws.com/thinkific-import/1006092/lDMACt5TR32ZrhxRzEd2__Q5A4295.jpg. Images are optimized for delivery; no synthetic likeness is used in the production site. Design concept mockups are internal references only.

The eight-photo training carousel reuses the hero, athlete and two original training images, plus four more existing Linktree downloads: `training-3.jpg` → `training-parallettes.webp`, `training-1.jpg` → `training-foundations.webp`, `training-4.jpg` → `training-bars.webp`, and `josh-profile.jpg` → `training-outdoors.webp`. These were resized to at most 1000px wide and compressed to WebP; the originals remain in ignored `research/raw/media/`.

## Content boundaries

No invented certifications, competition wins, training years, client totals, testimonials, body transformations or guaranteed results. No fabricated availability, booking calendar or payment confirmation. The Thinkific and Sellfy links above document the original stores. The current site links to the learning platform for purchases and uses [Josh’s four-answer rule](COACHING_INTAKE_AND_REVIEW.md) for level suggestions.

## Reproduction

`scripts/research.mjs` inventories each of the 564 accumulated SKILL.md files using its name and description, captures Linktree links, fetches linked pages and downloads public thumbnails. `research/pages.json` contains the crawl text and response statuses. Raw HTML is ignored by Git. The accumulated 501 MB local archive is also ignored and remains available on disk.
