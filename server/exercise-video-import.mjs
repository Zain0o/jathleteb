import { createHash, randomUUID } from "node:crypto";
import {
  copyFile,
  chmod,
  mkdir,
  open,
  readdir,
  stat,
  unlink,
} from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import { exerciseVideoMap } from "./exercise-videos.mjs";
import { createSupabaseStorage } from "./supabase-storage.mjs";

const sha256 = (file) =>
  new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(file)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => resolve(hash.digest("hex")))
      .on("error", reject);
  });
async function isMp4(file) {
  const handle = await open(file, "r");
  try {
    const bytes = Buffer.alloc(12);
    const { bytesRead } = await handle.read(bytes, 0, 12, 0);
    return bytesRead >= 12 && bytes.subarray(4, 8).toString() === "ftyp";
  } finally {
    await handle.close();
  }
}

// Reads <directory>/<slug>.mp4 for every slug in exercise-videos.json and
// stores each as private media (Supabase private bucket when configured,
// otherwise the media directory), then links it to its exercise slug. Safe to
// repeat: unchanged files are skipped, a changed file replaces the link.
export async function importExerciseVideos({
  db,
  config,
  directory,
  dryRun = false,
  log = () => {},
}) {
  const present = new Set(
    (await readdir(directory))
      .filter((f) => f.endsWith(".mp4"))
      .map((f) => f.slice(0, -4)),
  );
  const slugs = Object.keys(exerciseVideoMap);
  const result = {
    imported: [],
    unchanged: [],
    missing: slugs.filter((s) => !present.has(s)),
    unmapped: [...present].filter((s) => !exerciseVideoMap[s]),
  };
  const storage = createSupabaseStorage(config);
  const limit = (config.mediaMaxMb ?? 500) * 1024 * 1024;
  if (!storage)
    await mkdir(config.mediaDirectory, { recursive: true, mode: 0o700 });
  // Check every file before writing anything, so a bad file never leaves a
  // half-finished import.
  const sizes = new Map();
  for (const slug of slugs.filter((s) => present.has(s))) {
    const source = path.join(directory, `${slug}.mp4`);
    const { size } = await stat(source);
    if (!(await isMp4(source)))
      throw new Error(`${slug}.mp4 is not an MP4 file.`);
    if (size > limit) throw new Error(`${slug}.mp4 is over the size limit.`);
    sizes.set(slug, size);
  }
  for (const [slug, size] of sizes) {
    const source = path.join(directory, `${slug}.mp4`);
    const digest = await sha256(source);
    const existing = (
      await db.query(
        "SELECT media_id,sha256 FROM exercise_videos WHERE slug=$1",
        [slug],
      )
    ).rows[0];
    if (existing?.sha256 === digest) {
      result.unchanged.push(slug);
      continue;
    }
    log(
      `${dryRun ? "would import" : "importing"} ${slug} (${(size / 1048576).toFixed(1)} MB)`,
    );
    if (!dryRun) {
      const id = randomUUID();
      if (storage) await storage.upload(id, source, "video/mp4", size);
      else {
        const target = path.join(config.mediaDirectory, id);
        await copyFile(source, target);
        await chmod(target, 0o600);
      }
      try {
        await db.transaction(async (tx) => {
          await tx.query(
            "INSERT INTO media(id,filename,original_name,mime,size) VALUES($1,$2,$3,'video/mp4',$4)",
            [id, id, `${exerciseVideoMap[slug].title} (technique).mp4`, size],
          );
          await tx.query(
            `INSERT INTO exercise_videos(slug,media_id,sha256) VALUES($1,$2,$3)
             ON CONFLICT (slug) DO UPDATE SET media_id=EXCLUDED.media_id,sha256=EXCLUDED.sha256`,
            [slug, id, digest],
          );
        });
      } catch (error) {
        if (storage) await storage.remove(id).catch(() => {});
        else await unlink(path.join(config.mediaDirectory, id)).catch(() => {});
        throw error;
      }
    }
    result.imported.push(slug);
  }
  return result;
}
