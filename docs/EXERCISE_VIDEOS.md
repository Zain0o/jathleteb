# Exercise technique videos

Josh's technique videos are tied to exercises by name and are private. They came in two Drive folders: 47 on 30 Nov 2026 (`1tmWS97268nOCamopUdZOtT2uC7-E2hta`) and 9 more on 10 Dec 2026 (`1-QRGuj0mfYXH9rO6rT8nRostie_RC8Xy`, labelled "the rest of the vids and pictures for each programme"). 61 of the 64 programme exercises now have a video.

## How it works

- `server/exercise-videos.json` maps each video (file slug) to the exact exercise names used in `server/programmes/*.json`. A test checks every name exists and none is mapped twice.
- Files are converted from iPhone `.MOV` (HEVC) to MP4 (H.264/AAC, short side 720 px, fast-start), because the app only accepts MP4 and WebM and browsers can't play HEVC reliably. About 126 MB for the first 47 and 18 MB for the 9 added on 10 Dec; the largest file is 6.5 MB, far below the 50 MB Supabase limit.
- `scripts/import-exercise-videos.mjs <folder> [--dry-run | --confirm]` stores each file in the **private** media store (the Supabase private bucket when `SUPABASE_*` is set, otherwise `MEDIA_DIRECTORY`) and links it in `exercise_videos` (migration 0018). Without `--confirm` it only reports. Re-running skips unchanged files. Every file is checked before anything is written.
- `GET /api/courses/:id` returns `exerciseVideos` (exercise name → media id) only after the course access check. The browser plays a video through the normal protected-playback lease (watermarked, one device at a time, 90-second lease, no-store).
- Who can watch: Josh, and anyone with an active paid enrolment on a 12-week programme, weekly routine or customised plan. Free samples, refunded or revoked enrolments and logged-out visitors can't. There is no public URL.
- The programme page says "Tap an exercise to watch its video" and marks exercises that have one. Others still show "Technique video coming soon".

## Not uploaded yet

Nothing has been uploaded to production storage: that needs the live Supabase credentials, which are not used here. Converted files are in `/workspace/jathleteb-brief/videos-mp4/` on the build box. Run the importer once from a machine that has the production environment, with `--dry-run` first.

## Josh's WhatsApp answers (12 Dec 2026)

### Pike holds

Josh chose the original 30 Nov takes. Use `pike-holds.mp4` for Pike hold (top) and `pike-holds-at-the-bottom.mp4` for Pike hold (bottom). Leave the 10 Dec indoor takes (`pike-holds-at-top.mp4` and `pike-holds-at-bottom.mp4`) unmapped.

### Confirmed spares

Josh confirmed these four clips are spares. Leave them unmapped and out of the import.

- `3:2:1 tempo dips` appears only in the £25 PDF plans. The exercise "Negative dips (5 sec down)" needs its own clip.
- `Chin above the bar hold` is a standalone hold. The programmes use the "to dead hang" and "forehead to bar" versions.
- `L-sit` has no matching programme exercise.
- `side lunges` is a spare because the "Cossack squats / side lunges" row uses the Cossack video.

### Missing clips

We expect the three remaining clips from Josh on **Monday 14 Dec 2026**.

- Bodyweight bicep curls
- Negative dips (5 sec down)
- Sit-ups

## Assumptions to confirm

- "Chin ups outside" is used for Chin-ups. "Hanging leg lifts controlled" is used for Hanging leg raises.
- One video covers each exercise wherever it appears, including tests and ladders (for example Max pull-ups test uses Pull ups, Muscle-up ladder uses Muscle up, Squats (every minute on the minute) uses Squats).
- "Dips" (10 Dec) covers Dips, Bodyweight dips and Max dips test. "Pulls to push ups" covers Pull-ups into push-ups and its ladder. "Australian pulls to push ups" covers Australian pulls into push-ups. "Pseudo push up" is used for Pseudo push-ups.
