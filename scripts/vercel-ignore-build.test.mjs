import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(
  new URL("./vercel-ignore-build.mjs", import.meta.url),
);

function runIn(cwd, env = {}) {
  const cleanEnv = { ...process.env };
  for (const key of Object.keys(cleanEnv)) {
    if (key.startsWith("VERCEL_")) delete cleanEnv[key];
  }
  return spawnSync(process.execPath, [script], {
    cwd,
    encoding: "utf8",
    env: { ...cleanEnv, ...env },
  });
}

function git(cwd, args) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function write(filePath, content) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, content);
}

function commit(cwd, files, message = "fixture commit") {
  for (const [file, content] of Object.entries(files)) {
    write(join(cwd, file), content);
  }
  git(cwd, ["add", "-A"]);
  git(cwd, ["commit", "--quiet", "-m", message]);
}

function initRepo(t) {
  const dir = mkdtempSync(join(tmpdir(), "vercel-ignore-build-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  git(dir, ["init", "--quiet", "--initial-branch=main"]);
  git(dir, ["config", "user.name", "Test Fixture"]);
  git(dir, ["config", "user.email", "fixture@example.invalid"]);
  commit(dir, { "README.md": "base\n" }, "base");
  git(dir, ["update-ref", "refs/remotes/origin/main", "HEAD"]);
  git(dir, ["checkout", "--quiet", "-b", "feature"]);
  return dir;
}

// Preview fixture where the feature commit changes the given files relative to origin/main.
function previewFixture(t, files) {
  const dir = initRepo(t);
  commit(dir, files, "change");
  return dir;
}

function assertSkip(result, reasonPattern) {
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /vercel-ignore-build: .*skip/);
  if (reasonPattern) assert.match(result.stdout, reasonPattern);
}

function assertBuild(result, reasonPattern) {
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout, /vercel-ignore-build: .*build/);
  if (reasonPattern) assert.match(result.stdout, reasonPattern);
}

test("root vercel.json wires ignoreCommand and keeps the other settings", () => {
  const configPath = new URL("../vercel.json", import.meta.url);
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  assert.equal(config.ignoreCommand, "node scripts/vercel-ignore-build.mjs");
  assert.deepEqual(Object.keys(config).sort(), [
    "buildCommand",
    "framework",
    "headers",
    "ignoreCommand",
    "outputDirectory",
    "rewrites",
  ]);
  assert.equal(config.buildCommand, "npm run build");
  assert.equal(config.outputDirectory, "dist");
  assert.equal(config.framework, "vite");
  assert.deepEqual(config.rewrites, [
    {
      source: "/api/:path*",
      destination: "https://jathleteb-platform.onrender.com/api/:path*",
    },
    { source: "/learn/:path*", destination: "/learn/index.html" },
  ]);
  assert.deepEqual(
    config.headers.map((entry) => entry.source),
    ["/(.*)", "/images/(.*)", "/assets/(.*)"],
  );
});

test("Dependabot preview branches skip even when the diff touches app code", (t) => {
  const dir = previewFixture(t, { "src/app.tsx": "export const app = 1;\n" });
  assertSkip(
    runIn(dir, {
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "dependabot/npm_and_yarn/vite-8.5.0",
    }),
    /Dependabot/,
  );
  assertSkip(
    runIn(dir, {
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "dependabot/github_actions/actions-abc123",
    }),
    /Dependabot/,
  );
});

test("CI-only, docs-only and markdown-only previews skip", (t) => {
  for (const files of [
    { ".github/workflows/quality.yml": "name: changed\n" },
    { "docs/guides/example.txt": "changed\n" },
    { "README.md": "changed\n" },
    { "src/notes.md": "changed\n" },
    {
      ".github/dependabot.yml": "version: 2\n",
      "docs/CI_FEEDBACK_LOOP.md": "changed\n",
      "CHANGELOG.md": "changed\n",
    },
  ]) {
    const dir = previewFixture(t, files);
    assertSkip(
      runIn(dir, {
        VERCEL_ENV: "preview",
        VERCEL_GIT_COMMIT_REF: "feature/docs",
      }),
      /only CI, docs or markdown/,
    );
  }
});

test("previews touching site, server, asset, dependency or script files build", (t) => {
  for (const files of [
    { "src/app.tsx": "export const app = 1;\n" },
    { "server/index.mjs": "export const server = 1;\n" },
    { "public/logo.svg": "<svg />\n" },
    { "package.json": '{"name":"fixture"}\n' },
    { "package-lock.json": '{"lockfileVersion":3}\n' },
    { "scripts/example.mjs": "export const script = 1;\n" },
    {
      "README.md": "changed\n",
      "docs/guide.md": "changed\n",
      "src/app.tsx": "export const app = 1;\n",
    },
  ]) {
    const dir = previewFixture(t, files);
    assertBuild(
      runIn(dir, {
        VERCEL_ENV: "preview",
        VERCEL_GIT_COMMIT_REF: "feature/runtime",
      }),
      /require a build/,
    );
  }
});

test("near-miss paths and renames into docs still build", (t) => {
  for (const files of [
    { "docsomething/guide.txt": "changed\n" },
    { ".githubx/workflow.yml": "changed\n" },
  ]) {
    const dir = previewFixture(t, files);
    assertBuild(runIn(dir, { VERCEL_GIT_COMMIT_REF: "feature/paths" }));
  }

  const dir = mkdtempSync(join(tmpdir(), "vercel-ignore-build-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  git(dir, ["init", "--quiet"]);
  git(dir, ["config", "user.name", "Test Fixture"]);
  git(dir, ["config", "user.email", "fixture@example.invalid"]);
  commit(dir, { "src/guide.txt": "content\n" }, "base with src file");
  git(dir, ["update-ref", "refs/remotes/origin/main", "HEAD"]);
  git(dir, ["checkout", "--quiet", "-b", "feature"]);
  mkdirSync(join(dir, "docs"), { recursive: true });
  renameSync(join(dir, "src/guide.txt"), join(dir, "docs/guide.txt"));
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "--quiet", "-m", "move src file into docs"]);
  assertBuild(
    runIn(dir, {
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "feature/rename",
    }),
    /src\/guide\.txt/,
  );
});

test("production always builds, even for Dependabot or docs-only changes", (t) => {
  const docsDir = previewFixture(t, { "docs/guide.md": "changed\n" });
  assertBuild(
    runIn(docsDir, {
      VERCEL_ENV: "production",
      VERCEL_GIT_COMMIT_REF: "feature/docs",
    }),
    /production/,
  );
  assertBuild(
    runIn(docsDir, {
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "main",
    }),
    /production/,
  );
  assertBuild(
    runIn(docsDir, {
      VERCEL_ENV: "production",
      VERCEL_GIT_COMMIT_REF: "dependabot/npm_and_yarn/vite-8.5.0",
    }),
    /production/,
  );

  const dependabotDir = previewFixture(t, {
    "src/app.tsx": "export const app = 1;\n",
  });
  assertBuild(
    runIn(dependabotDir, {
      VERCEL_ENV: "production",
      VERCEL_GIT_COMMIT_REF: "main",
    }),
    /production/,
  );
  assertBuild(
    runIn(dependabotDir, {
      VERCEL_ENV: "production",
      VERCEL_GIT_COMMIT_REF: "dependabot/npm_and_yarn/vite-8.5.0",
    }),
    /production/,
  );
});

test("missing base ref, shallow clone, git error and empty diff build by default", (t) => {
  const missingBase = (() => {
    const dir = mkdtempSync(join(tmpdir(), "vercel-ignore-build-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    git(dir, ["init", "--quiet"]);
    git(dir, ["config", "user.name", "Test Fixture"]);
    git(dir, ["config", "user.email", "fixture@example.invalid"]);
    commit(dir, { "README.md": "base\n" }, "base");
    git(dir, ["checkout", "--quiet", "-b", "feature"]);
    commit(dir, { "docs/guide.md": "changed\n" }, "docs");
    return dir;
  })();
  assertBuild(
    runIn(missingBase, {
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "feature/docs",
    }),
    /base ref origin\/main is unavailable/,
  );
  assertBuild(
    runIn(missingBase, {
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "feature/docs",
      VERCEL_GIT_PULL_REQUEST_BASE: "release",
    }),
    /base ref origin\/release is unavailable/,
  );

  // Specified PR base ref is missing even though origin/main exists: build, do not guess.
  const knownMain = previewFixture(t, { "docs/guide.md": "changed\n" });
  assertBuild(
    runIn(knownMain, {
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "feature/docs",
      VERCEL_GIT_PULL_REQUEST_BASE: "release",
    }),
    /base ref origin\/release is unavailable/,
  );

  const notGit = mkdtempSync(join(tmpdir(), "vercel-ignore-build-"));
  t.after(() => rmSync(notGit, { recursive: true, force: true }));
  assertBuild(
    runIn(notGit, {
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "feature/docs",
    }),
    /base ref origin\/main is unavailable/,
  );

  const emptyDiff = initRepo(t);
  assertBuild(
    runIn(emptyDiff, {
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "feature/empty",
    }),
    /no changed files/,
  );
  git(emptyDiff, ["commit", "--quiet", "--allow-empty", "-m", "empty commit"]);
  assertBuild(
    runIn(emptyDiff, {
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "feature/empty",
    }),
    /no changed files/,
  );

  const upstream = previewFixture(t, { "docs/guide.md": "changed\n" });
  const shallow = mkdtempSync(join(tmpdir(), "vercel-ignore-build-"));
  t.after(() => rmSync(shallow, { recursive: true, force: true }));
  git(shallow, [
    "clone",
    "--quiet",
    "--no-single-branch",
    "--depth",
    "1",
    `file://${upstream}`,
    "clone",
  ]);
  const cloneDir = join(shallow, "clone");
  git(cloneDir, ["checkout", "--quiet", "feature"]);
  assertBuild(
    runIn(cloneDir, {
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "feature/docs",
    }),
    /merge base with origin\/main is unavailable/,
  );
});

test("VERCEL_GIT_PULL_REQUEST_BASE selects the merge base branch", (t) => {
  const dir = initRepo(t);
  commit(dir, { "src/feature.ts": "export const feature = 1;\n" }, "feature");
  git(dir, ["update-ref", "refs/remotes/origin/release", "HEAD"]);
  commit(dir, { "docs/guide.md": "changed\n" }, "docs on top of release");

  // Relative to origin/main the diff includes src/feature.ts, so fallback builds.
  assertBuild(
    runIn(dir, {
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "feature/docs",
    }),
    /src\/feature\.ts/,
  );

  // Relative to the PR base origin/release only docs changed, so it skips.
  assertSkip(
    runIn(dir, {
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "feature/docs",
      VERCEL_GIT_PULL_REQUEST_BASE: "release",
    }),
    /only CI, docs or markdown/,
  );
});
