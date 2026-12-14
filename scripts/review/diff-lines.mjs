// Shared diff helpers for the PR review stack (global kit). No dependencies.
import { execFileSync } from "node:child_process";

// Files a reviewer must never spend attention on: lockfiles, generated output, binaries.
export const IGNORE_PATTERNS = [
  /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|poetry\.lock|Pipfile\.lock|Gemfile\.lock|composer\.lock|go\.sum|uv\.lock)$/,
  /(^|\/)(dist|build|out|coverage|\.next|\.turbo|\.expo|node_modules|vendor|generated|__generated__|playwright-report|test-results)\//,
  /\.(min\.js|min\.css|map|snap|lock|tsbuildinfo)$/,
  /\.(png|jpe?g|gif|webp|avif|ico|bmp|pdf|woff2?|ttf|otf|eot|mp3|mp4|mov|webm|zip|gz|tgz|jar|wasm)$/i,
  /(^|\/)\.github\/review\/review-rules\.md$/,
];

export function isIgnoredPath(file, extra = []) {
  return [...IGNORE_PATTERNS, ...extra].some((re) => re.test(file));
}

// Parse a unified diff into per-file added and removed lines with their line numbers.
export function parseDiff(text) {
  const files = new Map();
  let cur = null,
    oldLine = 0,
    newLine = 0;
  for (const raw of String(text || "").split("\n")) {
    if (raw.startsWith("diff --git ")) {
      const m = /^diff --git a\/(.+?) b\/(.+)$/.exec(raw);
      cur = {
        path: m ? m[2] : "",
        oldPath: m ? m[1] : "",
        status: "modified",
        added: [],
        removed: [],
        lines: [],
      };
      if (cur.path) files.set(cur.path, cur);
      continue;
    }
    if (!cur) continue;
    if (raw.startsWith("new file mode")) {
      cur.status = "added";
      cur.lines.push(raw);
      continue;
    }
    if (raw.startsWith("deleted file mode")) {
      cur.status = "deleted";
      cur.lines.push(raw);
      continue;
    }
    if (raw.startsWith("rename from ") || raw.startsWith("rename to ")) {
      cur.status = "renamed";
      cur.lines.push(raw);
      continue;
    }
    if (
      raw.startsWith("--- ") ||
      raw.startsWith("+++ ") ||
      raw.startsWith("index ") ||
      raw.startsWith("similarity index") ||
      raw.startsWith("Binary files")
    ) {
      if (raw.startsWith("Binary files")) cur.binary = true;
      continue;
    }
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (h) {
      oldLine = Number(h[1]);
      newLine = Number(h[2]);
      cur.lines.push(raw);
      continue;
    }
    if (raw.startsWith("\\")) continue;
    if (raw.startsWith("+")) {
      cur.added.push({ line: newLine, text: raw.slice(1) });
      cur.lines.push(raw);
      newLine++;
      continue;
    }
    if (raw.startsWith("-")) {
      cur.removed.push({ line: oldLine, text: raw.slice(1) });
      cur.lines.push(raw);
      oldLine++;
      continue;
    }
    if (raw.startsWith(" ")) {
      cur.lines.push(raw);
      oldLine++;
      newLine++;
    }
  }
  return { files };
}

export function git(args, cwd = process.cwd()) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

// Diff of the pull request: merge base of base and head, to head. Three-dot keeps main's own changes out.
export function prDiff(base, head, cwd = process.cwd()) {
  return git(
    [
      "diff",
      "--no-color",
      "--unified=3",
      "--find-renames",
      base + "..." + head,
    ],
    cwd,
  );
}

export const norm = (s) =>
  String(s ?? "")
    .replace(/\s+/g, " ")
    .trim();
