import { execFileSync } from "node:child_process";
import { chmodSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const git = (args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
try {
  let current;
  try {
    current = git(["config", "--get", "core.hooksPath"]);
  } catch (error) {
    if (error.status !== 1) throw error;
  }
  if (current && current !== ".githooks")
    throw new Error(
      "Existing core.hooksPath is configured; preserve it and integrate the quick check manually.",
    );
  if (
    !current &&
    existsSync(git(["rev-parse", "--git-path", "hooks/pre-push"]))
  )
    throw new Error(
      "An existing pre-push hook is installed; preserve it and integrate the quick check manually.",
    );
  chmodSync(new URL("../.githooks/pre-push", import.meta.url), 0o755);
  git(["config", "--local", "core.hooksPath", ".githooks"]);
  console.log("Installed read-only pre-push checks for this checkout.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
