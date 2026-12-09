// Builds nothing itself: run `npm run build` first. Fails if any text taken
// from Josh's paid programme guides (server/assistant-guide-content.mjs) is
// present in the browser bundle under dist/assets or the prerendered pages.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { guideAnswers } from "../server/assistant-guide-content.mjs";

const root = new URL("../dist/", import.meta.url).pathname;
function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? files(full) : [full];
  });
}
// Already public before this change: the training-details form tells everyone
// which kit Josh's programmes need. That sentence is not the leak being checked.
const alreadyPublic = [
  "Josh’s programmes need a pull-up bar, dip bars, a low bar for Australian pulls and resistance bands.",
];
const snippets = Object.entries(guideAnswers).flatMap(([topic, text]) => {
  // Distinctive fragments: 40-character windows from the answer.
  const clean = text.replace(/\s+/g, " ");
  const out = [];
  for (let i = 0; i + 40 <= clean.length; i += 30) {
    const snippet = clean.slice(i, i + 40);
    if (!alreadyPublic.some((known) => known.includes(snippet)))
      out.push([topic, snippet]);
  }
  return out;
});
const leaks = [];
for (const file of files(root).filter((f) => /\.(js|html|css)$/.test(f))) {
  const body = readFileSync(file, "utf8");
  for (const [topic, snippet] of snippets)
    if (body.includes(snippet))
      leaks.push(`${path.relative(root, file)}: ${topic}: "${snippet}"`);
}
if (leaks.length) {
  console.error(
    "Paid guide text found in the browser bundle:\n" + leaks.join("\n"),
  );
  process.exit(1);
}
console.log(
  `No paid guide text in dist (${snippets.length} fragments checked).`,
);
