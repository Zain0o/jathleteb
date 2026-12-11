import fs from "node:fs/promises";
import sharp from "sharp";

// Josh's programme pictures (Drive folder "Other vids", 10 Dec 2026) are
// portrait phone screenshots. Each becomes a 3:2 landscape cover, the shape
// every course card already uses, cut from the part of the frame that shows
// the athlete. `top` is where the crop starts as a share of the picture's
// height; `left` and `span` (shares of its width) narrow the crop to keep
// passers-by at the edge of the frame out of the cover. Originals live in research/raw/media/programme-pictures (ignored by
// git); the committed output is public/images/programme-<name>-{640,1200}.webp.
const input = "research/raw/media/programme-pictures/";
const output = "public/images/";
const pictures = [
  { name: "12-week-beginner", top: 0.2 },
  { name: "12-week-intermediate", top: 0.07 },
  { name: "12-week-advanced", top: 0.1 },
  { name: "pdf-beginner", top: 0.05, left: 0.02, span: 0.84 },
  { name: "pdf-intermediate", top: 0.05 },
  { name: "pdf-advanced", top: 0.26 },
  { name: "personalised", top: 0.07, left: 0, span: 0.8 },
  { name: "online-coaching", top: 0.02 },
];
const width = 1200;
const height = 800;
for (const { name, top, left: x = 0, span = 1 } of pictures) {
  const source = sharp(input + `${name}.png`);
  const meta = await source.metadata();
  const cropWidth = Math.round(meta.width * span);
  const left = Math.round(meta.width * x);
  const crop = Math.round(cropWidth * (height / width));
  const offset = Math.min(
    meta.height - crop,
    Math.max(0, Math.round(meta.height * top)),
  );
  const cover = await source
    .extract({ left, top: offset, width: cropWidth, height: crop })
    .resize(width, height)
    .toBuffer();
  await sharp(cover)
    .webp({ quality: 78, effort: 6 })
    .toFile(`${output}programme-${name}-1200.webp`);
  await sharp(cover)
    .resize({ width: 640 })
    .webp({ quality: 72, effort: 6 })
    .toFile(`${output}programme-${name}-640.webp`);
}
console.log("Optimized programme pictures.");
