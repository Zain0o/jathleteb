#!/usr/bin/env node
// Greps the ADDED lines of a diff (or all tracked files with --all) for banned words/claims.
// Banned phrases come from .agents/gate.json bannedWords (whole words, case-insensitive); repo additions
// live in .agents/banned-words.txt (one case-insensitive regular expression per line, '#' starts a comment).
// A reviewed, intentional hit can carry the marker "banned-ok" on the same line.
// Code identifiers and test/fixture files do not trigger (a banned word inside an identifier or a test fixture is a false positive).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const all = args.includes("--all");
const warnOnly = args.includes("--warn");
const base = opt("--base", "origin/main");
const gateFile = opt("--gate", ".agents/gate.json");
const wordsFile = opt("--words", ".agents/banned-words.txt");
const skip = opt(
  "--skip",
  "^(?:\\.agents/|\\.github/|scripts/|docs/compliance/|node_modules/|(?:.*/)?(?:tests?|__tests__|e2e|fixtures?)/|.*\\.(?:test|spec)\\.[^/]+$|.*lock.*\\.(json|yaml)$)",
);

const patterns = [];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
if (existsSync(gateFile)) {
  let gate;
  try {
    gate = JSON.parse(readFileSync(gateFile, "utf8"));
  } catch (e) {
    console.error("check-banned-words: invalid " + gateFile + ": " + e.message);
    process.exit(2);
  }
  for (const word of gate.bannedWords || []) {
    if (typeof word === "string" && word.trim())
      patterns.push(
        new RegExp(
          "(?<![A-Za-z0-9_])" + esc(word.trim()) + "(?![A-Za-z0-9_])",
          "i",
        ),
      );
  }
}
if (existsSync(wordsFile)) {
  for (const l of readFileSync(wordsFile, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))) {
    patterns.push(new RegExp(l, "i"));
  }
}
if (!existsSync(gateFile) && !existsSync(wordsFile)) {
  console.log(
    "check-banned-words: neither " +
      gateFile +
      " nor " +
      wordsFile +
      " found, nothing to check",
  );
  process.exit(0);
}
if (patterns.length === 0) {
  console.log(
    "check-banned-words: no patterns in " +
      gateFile +
      " or " +
      wordsFile +
      " (fill it in)",
  );
  process.exit(0);
}
const skipRe = new RegExp(skip);
const git = (a) =>
  execFileSync("git", a, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
const hits = [];
const scan = (file, no, text) => {
  if (skipRe.test(file) || text.includes("banned-ok")) return;
  for (const p of patterns)
    if (p.test(text))
      hits.push(
        file +
          ":" +
          no +
          ": " +
          text.trim().slice(0, 140) +
          "   [" +
          p.source +
          "]",
      );
};

if (all) {
  for (const file of git(["ls-files"]).split("\n").filter(Boolean)) {
    if (skipRe.test(file)) continue;
    let body = "";
    try {
      body = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    body.split("\n").forEach((line, i) => scan(file, i + 1, line));
  }
} else {
  let file = "",
    no = 0;
  for (const line of git([
    "diff",
    "--unified=0",
    "--no-color",
    base + "...HEAD",
  ]).split("\n")) {
    if (line.startsWith("+++ b/")) {
      file = line.slice(6);
      continue;
    }
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(line);
    if (h) {
      no = Number(h[1]);
      continue;
    }
    if (line.startsWith("+") && !line.startsWith("+++")) {
      scan(file, no, line.slice(1));
      no++;
    }
  }
}
if (hits.length) {
  console.log(
    "Banned-word hits (review by hand; a hit in user-visible copy blocks the merge):",
  );
  for (const h of hits) console.log("  " + h);
  process.exit(warnOnly ? 0 : 1);
}
console.log("check-banned-words: clean (" + patterns.length + " patterns)");
