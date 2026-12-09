// Usage: node scripts/import-exercise-videos.mjs <folder of slug.mp4 files> [--dry-run | --confirm]
// Uploads Josh's technique videos to the app's PRIVATE media storage and links
// them to exercises. Uses the same environment as the server (DATABASE_URL,
// SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_MEDIA_BUCKET, or
// MEDIA_DIRECTORY for local storage). Without --confirm it only reports.
import path from "node:path";
import { openDatabase } from "../server/db.mjs";
import { importExerciseVideos } from "../server/exercise-video-import.mjs";

const [directory, flag] = process.argv.slice(2);
if (!directory || !["--dry-run", "--confirm", undefined].includes(flag)) {
  console.error(
    "Usage: import-exercise-videos.mjs <folder> [--dry-run | --confirm]",
  );
  process.exit(2);
}
const dryRun = flag !== "--confirm";
const config = {
  mediaDirectory: path.resolve(
    process.env.MEDIA_DIRECTORY ?? ".platform-data/media",
  ),
  mediaMaxMb: Number(process.env.MEDIA_MAX_MB?.trim() || 500),
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  supabaseBucket: process.env.SUPABASE_MEDIA_BUCKET,
};
console.log(
  `${dryRun ? "DRY RUN" : "UPLOADING"}: storage=${config.supabaseBucket ? `supabase bucket ${config.supabaseBucket}` : `local ${config.mediaDirectory}`}, database=${process.env.DATABASE_URL ? "DATABASE_URL" : "local PGlite"}`,
);
const db = await openDatabase({
  url: process.env.DATABASE_URL,
  schema: process.env.DATABASE_SCHEMA,
});
try {
  const r = await importExerciseVideos({
    db,
    config,
    directory,
    dryRun,
    log: console.log,
  });
  console.log(
    `${dryRun ? "Would import" : "Imported"} ${r.imported.length}, unchanged ${r.unchanged.length}, missing files ${r.missing.length}, unmapped files ${r.unmapped.length}.`,
  );
  if (r.missing.length) console.log("Missing:", r.missing.join(", "));
  if (r.unmapped.length)
    console.log("Not in exercise-videos.json:", r.unmapped.join(", "));
  if (dryRun) console.log("Nothing was written. Add --confirm to upload.");
} finally {
  await db.close();
}
