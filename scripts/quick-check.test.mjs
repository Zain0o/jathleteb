import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdtemp,
  mkdir,
  copyFile,
  writeFile,
  rm,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("pre-push checks validate the pushed commit and block formatting, type and checkout errors", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "jathleteb-push-fixture-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const git = (args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const commit = () => {
    git(["add", "."]);
    git(["commit", "--quiet", "-m", "Synthetic quick-check fixture"]);
    return git(["rev-parse", "HEAD"]);
  };
  await mkdir(join(root, "scripts"));
  await mkdir(join(root, "src"));
  await copyFile(
    new URL("quick-check.mjs", import.meta.url),
    join(root, "scripts/quick-check.mjs"),
  );
  await writeFile(
    join(root, "package.json"),
    '{"private":true,"type":"module"}\n',
  );
  await writeFile(
    join(root, "tsconfig.json"),
    '{"compilerOptions":{"noEmit":true,"skipLibCheck":true,"types":[]},"include":["src"]}\n',
  );
  await writeFile(join(root, ".gitignore"), "node_modules/\n*.tsbuildinfo\n");
  await writeFile(join(root, "src/example.ts"), "export const value = 1;\n");
  await symlink(
    fileURLToPath(new URL("../node_modules", import.meta.url)),
    join(root, "node_modules"),
  );
  git(["init", "--quiet"]);
  // Ephemeral Git history only; never pushed or presented as contributions.
  git(["config", "user.name", "Quick check test fixture"]);
  git(["config", "user.email", "fixture@example.invalid"]);
  const first = commit();
  git(["update-ref", "refs/remotes/origin/feature-course-branch", first]);
  const check = (sha, remoteSha = "0".repeat(40)) =>
    spawnSync(process.execPath, ["scripts/quick-check.mjs", "--pre-push"], {
      cwd: root,
      encoding: "utf8",
      input: `refs/heads/fixture ${sha} refs/heads/fixture ${remoteSha}\n`,
    });
  const good = check(first);
  assert.equal(good.status, 0, good.stdout + good.stderr);
  await writeFile(join(root, "src/example.ts"), "export const value=2;\n");
  const unformatted = commit();
  assert.notEqual(check(unformatted, first).status, 0);
  await writeFile(
    join(root, "src/example.ts"),
    'export const value: number = "wrong type";\n',
  );
  const invalid = commit();
  const typeError = check(invalid, first);
  assert.notEqual(typeError.status, 0);
  assert.match(typeError.stdout + typeError.stderr, /TS2322/);
  const mismatched = check(first);
  assert.notEqual(mismatched.status, 0);
  assert.match(mismatched.stderr, /another HEAD/);
  await writeFile(join(root, "uncommitted.txt"), "Synthetic fixture\n");
  const dirty = check(invalid);
  assert.notEqual(dirty.status, 0);
  assert.match(dirty.stderr, /Commit or stash/);
});
