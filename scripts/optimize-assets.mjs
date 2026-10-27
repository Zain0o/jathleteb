import fs from "node:fs/promises";
import sharp from "sharp";

const dir = "public/images/";
await fs.mkdir("research/raw/media", { recursive: true });
async function original(name) {
  try {
    await fs.access(dir + name);
    return dir + name;
  } catch {
    return "research/raw/media/" + name;
  }
}
for (const [input, output, width] of [
  ["hero.jpg", "hero.webp", 1400],
  ["athlete.jpg", "athlete.webp", 1100],
  ["training-6.jpg", "training-6.webp", 1000],
  ["training-2.jpg", "training-2.webp", 1000],
  ["training-3.jpg", "training-parallettes.webp", 1000],
  ["training-1.jpg", "training-foundations.webp", 1000],
  ["training-4.jpg", "training-bars.webp", 1000],
  ["josh-profile.jpg", "training-outdoors.webp", 1000],
]) {
  await sharp(await original(input))
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 83 })
    .toFile(dir + output);
}
await sharp(await original("training-6.jpg"))
  .resize(1200, 630, { fit: "cover", position: "centre" })
  .jpeg({ quality: 82 })
  .toFile(dir + "social.jpg");
for (const [name, width, quality] of [
  ["hero-small", 640, 45],
  ["hero-medium", 800, 42],
  ["hero", 1200, 50],
]) {
  await sharp(dir + "hero.webp")
    .resize({ width, withoutEnlargement: true })
    .avif({ quality, effort: 6 })
    .toFile(dir + name + ".avif");
}
for (const name of await fs.readdir(dir)) {
  if (name.endsWith(".jpg") && name !== "social.jpg")
    await fs.rename(dir + name, "research/raw/media/" + name);
}
console.log(
  "Optimized production media; original files retained in research/raw/media.",
);
