import { execFileSync } from "node:child_process";
import { chmodSync, accessSync, constants, readdirSync } from "node:fs";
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
  if (!current) {
    const hooks = git([
      "rev-parse",
      "--path-format=absolute",
      "--git-path",
      "hooks",
    ]);
    let names = [];
    try {
      names = readdirSync(hooks);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    const active = names.filter((name) => {
      if (name.endsWith(".sample")) return false;
      try {
        accessSync(`${hooks}/${name}`, constants.X_OK);
        return true;
      } catch {
        return false;
      }
    });
    if (active.length)
      throw new Error(
        `Existing active hooks (${active.join(", ")}) must be preserved; integrate the quick check manually.`,
      );
  }
  chmodSync(new URL("../.githooks/pre-push", import.meta.url), 0o755);
  git(["config", "--local", "core.hooksPath", ".githooks"]);
  console.log("Installed read-only pre-push checks for this checkout.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
