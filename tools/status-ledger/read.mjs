#!/usr/bin/env node
// Status ledger reader (lead-kit #114). One call for a bot's "what's the state" step.
//   node tools/status-ledger/read.mjs --repos Plated,jathleteb,lead-kit [--pr N] [--json] [--owner Zain0o] [--branch ledger]
// Public repos: raw.githubusercontent.com/<owner>/<repo>/<branch>/status/ledger.json.
// Private lead-kit: gh api repos/<owner>/<repo>/contents/status/ledger.json?ref=<branch> (Accept: application/vnd.github.raw).
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { formatLedger, validateLedger } from "./lib.mjs";

export const DEFAULT_REPOS = ["Plated", "jathleteb", "lead-kit"];
export const PRIVATE_REPOS = new Set(["lead-kit", "Zain0o/lead-kit"]);
export const RAW_BASE = "https://raw.githubusercontent.com";

export function repoSlug(name, owner = "Zain0o") {
  return String(name).includes("/") ? String(name) : owner + "/" + name;
}

export async function fetchPublicLedger(
  slug,
  { branch = "ledger", fetchImpl = globalThis.fetch, rawBase = RAW_BASE } = {},
) {
  const url = rawBase + "/" + slug + "/" + branch + "/status/ledger.json";
  const res = await fetchImpl(url, { headers: { accept: "application/json" } });
  if (!res || !res.ok)
    throw new Error(
      "ledger fetch failed: HTTP " + (res ? res.status : "no response"),
    );
  return res.json();
}

export function fetchPrivateLedger(
  slug,
  { branch = "ledger", gh = defaultGh } = {},
) {
  const out = gh([
    "api",
    "repos/" + slug + "/contents/status/ledger.json?ref=" + branch,
    "-H",
    "Accept: application/vnd.github.raw",
  ]);
  return JSON.parse(out);
}

function defaultGh(args) {
  return execFileSync("gh", args, {
    encoding: "utf8",
    timeout: 30e3,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

export async function readRepo(
  name,
  {
    owner = "Zain0o",
    branch = "ledger",
    fetchImpl = globalThis.fetch,
    gh = defaultGh,
  } = {},
) {
  const slug = repoSlug(name, owner);
  const isPrivate = PRIVATE_REPOS.has(name) || PRIVATE_REPOS.has(slug);
  try {
    const ledger = isPrivate
      ? fetchPrivateLedger(slug, { branch, gh })
      : await fetchPublicLedger(slug, { branch, fetchImpl });
    const errs = validateLedger(ledger);
    if (errs.length)
      return { repo: slug, ledger: null, error: "invalid ledger: " + errs[0] };
    return { repo: slug, ledger, error: null };
  } catch (e) {
    return {
      repo: slug,
      ledger: null,
      error: String((e && e.message) || e)
        .split("\n")[0]
        .slice(0, 240),
    };
  }
}

export async function readRepos(names = DEFAULT_REPOS, deps = {}) {
  const list = Array.isArray(names)
    ? names
    : String(names)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
  const out = [];
  for (const name of list) out.push(await readRepo(name, deps));
  return out;
}

export function selectPr(results, prNumber) {
  const n = Number(prNumber);
  return results.map((r) => {
    const pr =
      r.ledger && r.ledger.prs ? r.ledger.prs[String(n)] || null : null;
    return { ...r, pr };
  });
}

export function render(results, { pr = null, json = false } = {}) {
  if (json)
    return JSON.stringify(
      pr != null ? selectPr(results, pr) : results,
      null,
      2,
    );
  const lines = [];
  for (const r of pr != null ? selectPr(results, pr) : results) {
    if (r.error) {
      lines.push(r.repo + " ERROR " + r.error);
      continue;
    }
    if (pr != null) {
      if (!r.pr) {
        lines.push(r.repo + " #" + pr + " not found");
        continue;
      }
      const l = {
        ...r.ledger,
        repo: r.repo,
        prs: { [String(r.pr.number)]: r.pr },
      };
      lines.push(...formatLedger(l, pr));
    } else {
      lines.push(...formatLedger({ ...r.ledger, repo: r.repo }));
    }
  }
  return lines.join("\n") + (lines.length ? "\n" : "");
}

function arg(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : null;
}

async function main(argv) {
  const repos = (arg(argv, "--repos") || DEFAULT_REPOS.join(","))
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const pr = arg(argv, "--pr");
  const json = argv.includes("--json");
  const results = await readRepos(repos, {
    owner: arg(argv, "--owner") || "Zain0o",
    branch: arg(argv, "--branch") || "ledger",
  });
  process.stdout.write(render(results, { pr, json }));
  if (results.some((r) => r.error)) process.exitCode = 1;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await main(process.argv.slice(2));
