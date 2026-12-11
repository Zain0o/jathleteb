# Course cover artwork

The default learning-programme covers use a restrained outdoor-training direction: blue rubber courts, green fencing, ordinary equipment and natural daylight. The previous studio set with stone plinths, airborne chalk and coloured light has been retired.

| Level        | Subject                                    | Assets                                                    |
| ------------ | ------------------------------------------ | --------------------------------------------------------- |
| Beginner     | Low black parallettes on a blue court      | `public/images/course-beginner-court-{640,1280}.webp`     |
| Intermediate | Wooden rings at an outdoor exercise park   | `public/images/course-intermediate-court-{640,1280}.webp` |
| Advanced     | A worn outdoor pull-up bar and steel joint | `public/images/course-advanced-court-{640,1280}.webp`     |

These are photo-inspired course illustrations created with the built-in image tool on 2 November 2026, not documentary photographs of Josh or student results. Existing athlete photography is retained elsewhere. Full-resolution source renders remain in the local generated-images archive.

`CourseCover` uses the new responsive sources for both current and legacy default cover paths. Custom coach cover paths are preserved. New filenames prevent browsers from reusing cached studio images; sample seeding also upgrades only recognised old defaults.

## Josh's product pictures (11 Dec 2026)

Josh sent eight real photographs of himself on 10 Dec 2026 (Drive folder `1-QRGuj0mfYXH9rO6rT8nRostie_RC8Xy`), one per product. They replace the generated court illustrations everywhere the default cover paths were used. The stored `course-<level>-court-1280.webp` paths are unchanged; `CourseCover` now maps them by product and level, so no database migration is needed.

| Product                     | Where it shows                                                 | Assets                                                    |
| --------------------------- | -------------------------------------------------------------- | --------------------------------------------------------- |
| 12-week programme, 3 levels | Landing course card; learning-platform catalogue, dashboard    | `public/images/programme-12-week-<level>-{640,1200}.webp` |
| £25 PDF programme, 3 levels | Landing "PDF programme" card; platform weekly-routine products | `public/images/programme-pdf-<level>-{640,1200}.webp`     |
| £50 personalised plan       | Platform "Customised 7-day plan" product                       | `public/images/programme-personalised-{640,1200}.webp`    |
| Online coaching             | Landing "Online coaching" card                                 | `public/images/programme-online-coaching-{640,1200}.webp` |

The originals are portrait phone screenshots. `scripts/optimize-programme-pictures.mjs` cuts each one to the 3:2 shape the cards already use, from the part that shows Josh (and trims passers-by at the edge where it can), and writes a 1200 px and a 640 px WebP. Put the originals in `research/raw/media/programme-pictures/` (ignored by git) to run it. Custom cover paths chosen by the coach are still shown as they are.
