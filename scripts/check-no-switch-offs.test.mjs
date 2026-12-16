import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const checker = fileURLToPath(
  new URL("./check-no-switch-offs.mjs", import.meta.url),
);
const fixtures = fileURLToPath(
  new URL("./__fixtures__/switch-offs/", import.meta.url),
);

function readFixture(name) {
  const root = path.join(fixtures, name);
  const files = {};
  const walk = (directory, prefix = "") => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const relative = path.posix.join(prefix, entry.name);
      if (entry.isDirectory()) walk(path.join(directory, entry.name), relative);
      else
        files[relative] = readFileSync(
          path.join(directory, entry.name),
          "utf8",
        );
    }
  };
  walk(root);
  return files;
}

function runFixture(files, original = {}, args = ["--base", "origin/main"]) {
  const cwd = mkdtempSync(path.join(tmpdir(), "jathleteb-switch-offs-"));
  const git = (...gitArgs) => execFileSync("git", gitArgs, { cwd });
  function commit(contents) {
    for (const [name, text] of Object.entries(contents)) {
      const file = path.join(cwd, name);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, text);
    }
    git("add", "--all");
    git(
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--quiet",
      "--no-gpg-sign",
      "--allow-empty",
      "-m",
      "Fixture",
    );
  }

  try {
    git("init", "--quiet", "-b", "main");
    commit(original);
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    git("switch", "--quiet", "-c", "el/fixture");
    commit(files);
    return spawnSync(process.execPath, [checker, ...args], {
      cwd,
      encoding: "utf8",
    });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

test("lists every added suppression, focused test, retry and weakened check with its line number", () => {
  const result = runFixture(readFixture("violations"));
  assert.equal(result.status, 1, result.stderr);
  assert.match(
    result.stdout,
    /src\/page\.tsx:2 +LINT-OR-TYPE-SUPPRESSION +\/\/ eslint-disable-next-line/,
  );
  assert.match(
    result.stdout,
    /src\/page\.tsx:3 +LINT-OR-TYPE-SUPPRESSION +\/\/ @ts-ignore/,
  );
  assert.match(
    result.stdout,
    /src\/page\.tsx:4 +COVERAGE-IGNORE +\/\* c8 ignore next \*\//,
  );
  assert.match(
    result.stdout,
    /src\/page\.tsx:5 +SCANNER-IGNORE +\/\/ nosemgrep/,
  );
  assert.match(
    result.stdout,
    /tests\/page\.spec\.ts:1 +FOCUSED-OR-SKIPPED-TEST +test\.only/,
  );
  assert.match(
    result.stdout,
    /tests\/page\.spec\.ts:2 +FOCUSED-OR-SKIPPED-TEST +test\.skip/,
  );
  assert.match(
    result.stdout,
    /playwright\.config\.ts:1 +TEST-RETRY +export default \{ retries: 2 \}/,
  );
  assert.match(
    result.stdout,
    /tsconfig\.json:1 +WEAKENED-TS-CONFIG +\{ "compilerOptions": \{ "strict": false \} \}/,
  );
  assert.match(
    result.stdout,
    /package\.json:3 +TEST-RETRY +"test": "playwright test --retries 2"/,
  );
  assert.match(
    result.stdout,
    /check\.sh:1 +CI-FAILURE-IGNORED +npm test \|\| true/,
  );
  assert.match(
    result.stdout,
    /\.github\/workflows\/test\.yml:2 +CI-FAILURE-IGNORED +- continue-on-error: true/,
  );
  assert.match(
    result.stdout,
    /\.github\/workflows\/test\.yml:3 +CI-FAILURE-IGNORED +run: npm test \|\| true/,
  );
  assert.match(
    result.stdout,
    /script\.py:1 +PYTHON-SUPPRESSION +x = 1 +# noqa/,
  );
  assert.match(
    result.stdout,
    /script\.py:2 +PYTHON-SUPPRESSION +y = 2 +# type: ignore/,
  );
  assert.match(
    result.stdout,
    /script\.py:3 +PYTHON-SUPPRESSION +@pytest\.mark\.skip/,
  );
  assert.match(result.stdout, /15 switch-off\(s\) added/);
  assert.match(
    result.stdout,
    /A real exception goes in \.agents\/switch-offs-allowed\.txt with a reason/,
  );
});

test("ignores unchanged lines, removals, documentation and zero retries", () => {
  const result = runFixture(readFixture("clean"), {
    ".github/workflows/review.yml": "run: npm test || true\n",
    "src/page.tsx": "export const page = 1;\n",
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(
    result.stdout,
    /check-no-switch-offs: clean \(origin\/main\.\.\.HEAD\)/,
  );
  assert.doesNotMatch(result.stdout, /switch-off\(s\) added/);
});

test("reviewed allow-list globs skip only the named path and JSON reports no hits", () => {
  const result = runFixture(readFixture("allowlisted"), {}, [
    "--base",
    "origin/main",
    "--json",
  ]);
  const report = JSON.parse(result.stdout);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(report.base, "origin/main");
  assert.deepEqual(report.hits, []);
  assert.deepEqual(report.assertLoss, []);
});

test("warns when a test file loses net assertion lines", () => {
  const result = runFixture(
    {
      "tests/a.spec.ts":
        'import { test } from "node:test";\nassert.equal(1, 1);\n',
    },
    {
      "tests/a.spec.ts":
        'import { test } from "node:test";\nassert.equal(1, 1);\nassert.equal(2, 2);\n',
    },
  );
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(
    result.stdout,
    /warning: tests\/a\.spec\.ts has a net loss of 1 assertion line\(s\)/,
  );
});
