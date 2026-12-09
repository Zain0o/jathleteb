# Exercise technique videos

Josh's 47 technique videos (Drive folder `1tmWS97268nOCamopUdZOtT2uC7-E2hta`, 30 Nov 2026) are tied to exercises by name and are private.

## How it works

- `server/exercise-videos.json` maps each video (file slug) to the exact exercise names used in `server/programmes/*.json`. A test checks every name exists and none is mapped twice.
- Files are converted from iPhone `.MOV` (HEVC) to MP4 (H.264/AAC, short side 720 px, fast-start), because the app only accepts MP4 and WebM and browsers can't play HEVC reliably. About 126 MB for all 47.
- `scripts/import-exercise-videos.mjs <folder> [--dry-run | --confirm]` stores each file in the **private** media store (the Supabase private bucket when `SUPABASE_*` is set, otherwise `MEDIA_DIRECTORY`) and links it in `exercise_videos` (migration 0018). Without `--confirm` it only reports. Re-running skips unchanged files. Every file is checked before anything is written.
- `GET /api/courses/:id` returns `exerciseVideos` (exercise name → media id) only after the course access check. The browser plays a video through the normal protected-playback lease (watermarked, one device at a time, 90-second lease, no-store).
- Who can watch: Josh, and anyone with an active paid enrolment on a 12-week programme, weekly routine or customised plan. Free samples, refunded or revoked enrolments and logged-out visitors can't. There is no public URL.
- The programme page says "Tap an exercise to watch its video" and marks exercises that have one. Others still show "Technique video coming soon".

## Not uploaded yet

Nothing has been uploaded to production storage: that needs the live Supabase credentials, which are not used here. Converted files are in `/workspace/jathleteb-brief/videos-mp4/` on the build box. Run the importer once from a machine that has the production environment, with `--dry-run` first.

## Exercises with no video (ask Josh)

Australian pulls into push-ups, Bodyweight bicep curls, Bodyweight dips, Dips, Hip flexor lifts, Max dips test, Negative dips (5 sec down), Pseudo push-ups, Pull-ups into push-ups, Pull-ups into push-ups ladder, Sit-ups, Wall walks.

## Videos that don't match an exercise (ask Josh)

- `Chin above the bar hold` (only the "to dead hang" and "forehead to bar" versions are used)
- `L-sit` (no exercise with that name)
- `side lunges` (the programmes have "Cossack squats / side lunges" as one row, which uses the Cossack video)

## Assumptions to confirm

- "Chin ups outside" is used for Chin-ups. "Pike holds" is used for Pike hold (top). "Hanging leg lifts controlled" is used for Hanging leg raises.
- One video covers each exercise wherever it appears, including tests and ladders (for example Max pull-ups test uses Pull ups, Muscle-up ladder uses Muscle up, Squats (every minute on the minute) uses Squats).
- Straight bar dips has a video, but plain Dips doesn't, so Dips is left without one rather than guessing.
