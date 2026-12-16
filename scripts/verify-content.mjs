import fs from "node:fs";
import assert from "node:assert/strict";

const links = JSON.parse(
  fs.readFileSync("research/linktree.json", "utf8"),
).links;
const source = fs.readFileSync("src/data.ts", "utf8");
const products = links.filter((l) => /thinkific|sellfy/.test(l.url));
assert.equal(products.length, 6);
for (const p of products)
  assert.ok(source.includes(p.url), `Product missing: ${p.title}`);
const images = [
  "hero.webp",
  "athlete.webp",
  "training-6.webp",
  "training-2.webp",
  "social.jpg",
];
for (const p of images) assert.ok(fs.statSync(`public/images/${p}`).size > 0);
const files = [
  "src/App.tsx",
  "src/data.ts",
  "src/components/Header.tsx",
  "src/components/Programmes.tsx",
];
for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  assert.ok(!/[—–]/.test(text), `Unexpected dash in ${file}`);
}
function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const name = `${dir}/${entry.name}`;
    return entry.isDirectory() ? sourceFiles(name) : [name];
  });
}
for (const file of sourceFiles("src")) {
  const text = fs.readFileSync(file, "utf8");
  assert.ok(
    !/best option/i.test(text),
    `Unwanted "best option" claim in ${file}`,
  );
}
console.log(
  'Verified all six original product URLs, five optimized assets, visible copy checks and no "best option" claim in src.',
);
