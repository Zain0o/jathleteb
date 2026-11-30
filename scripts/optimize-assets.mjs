import fs from "node:fs/promises";
import sharp from "sharp";

const dir = "public/images/";
await fs.mkdir("research/raw/media", { recursive: true });
async function exists(name) {
  try {
    await fs.access(name);
    return true;
  } catch {
    return false;
  }
}
async function original(name) {
  if (await exists(dir + name)) return dir + name;
  if (await exists("research/raw/media/" + name))
    return "research/raw/media/" + name;
  return null;
}

// Full-size web images from the camera originals. The originals stay out of
// git (research/raw is ignored), so a fresh checkout keeps the committed files.
const fromOriginals = [
  ["hero.jpg", "hero.webp", 1400],
  ["athlete.jpg", "athlete.webp", 1100],
  ["training-6.jpg", "training-6.webp", 1000],
  ["training-2.jpg", "training-2.webp", 1000],
  ["training-3.jpg", "training-parallettes.webp", 1000],
  ["training-1.jpg", "training-foundations.webp", 1000],
  ["training-4.jpg", "training-bars.webp", 1000],
  ["josh-profile.jpg", "training-outdoors.webp", 1000],
];
const sources = await Promise.all(
  fromOriginals.map(([input]) => original(input)),
);
if (sources.every(Boolean)) {
  for (const [index, [, output, width]] of fromOriginals.entries()) {
    await sharp(sources[index])
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 83 })
      .toFile(dir + output);
  }
  await sharp(await original("training-6.jpg"))
    .resize(1200, 630, { fit: "cover", position: "centre" })
    .jpeg({ quality: 82 })
    .toFile(dir + "social.jpg");
} else {
  console.log(
    "Camera originals not found in research/raw/media; kept the committed full-size images.",
  );
}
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

// Smaller copies for places that never show the full size. Training carousel
// cards are about 280 CSS px (up to 1.3x when focused) and the WebGL canvas
// caps its pixel ratio at 2, so 640 px covers them; the lightbox keeps the
// full image. The athlete portrait uses its copy below about 640 device px.
for (const [input, output] of [
  ["athlete.webp", "athlete-640.webp"],
  ["training-6.webp", "training-6-640.webp"],
  ["training-2.webp", "training-2-640.webp"],
  ["training-parallettes.webp", "training-parallettes-640.webp"],
  ["training-foundations.webp", "training-foundations-640.webp"],
  ["training-bars.webp", "training-bars-640.webp"],
  ["training-outdoors.webp", "training-outdoors-640.webp"],
]) {
  await sharp(dir + input)
    .resize({ width: 640, withoutEnlargement: true })
    .webp({ quality: 75, effort: 6 })
    .toFile(dir + output);
}

// The generated course covers have no originals in this repository. The
// beginner court's fine rubber texture made it about twice the size of its
// siblings, so a cover over budget is re-encoded once at quality 70 and only
// kept if that reaches the budget. Covers within budget are left untouched on
// later runs.
for (const level of ["beginner", "intermediate", "advanced"]) {
  const large = `${dir}course-${level}-court-1280.webp`;
  const small = `${dir}course-${level}-court-640.webp`;
  if ((await fs.stat(small)).size > 60_000)
    await sharp(large)
      .resize({ width: 640 })
      .webp({ quality: 70, effort: 6 })
      .toFile(small);
  if ((await fs.stat(large)).size > 200_000) {
    const recompressed = await sharp(await fs.readFile(large))
      .webp({ quality: 70, effort: 6 })
      .toBuffer();
    // Only keep a pass that reaches the budget. Re-encoding a file that is
    // still over budget on every run would lose a little more quality each time.
    if (recompressed.length <= 200_000) await fs.writeFile(large, recompressed);
    else
      console.warn(
        `${large} is still over budget at quality 70; left unchanged. Replace it from a fresh export.`,
      );
  }
}

// Raster copies of the tab icon for iOS home screens and browsers without SVG
// favicons. iOS shows transparent corners as black, so the touch icon is
// flattened onto the icon's own background.
const icon = await fs.readFile("public/wordmark-initial.svg");
await sharp(icon, { density: 72 * (180 / 32) })
  .resize(180, 180)
  .flatten({ background: "#121412" })
  .png({ compressionLevel: 9 })
  .toFile("public/apple-touch-icon.png");
await sharp(icon, { density: 72 })
  .resize(32, 32)
  .png({ compressionLevel: 9 })
  .toFile("public/favicon-32.png");

for (const name of await fs.readdir(dir)) {
  if (name.endsWith(".jpg") && name !== "social.jpg")
    await fs.rename(dir + name, "research/raw/media/" + name);
}
console.log(
  "Optimized production media; original files retained in research/raw/media.",
);
