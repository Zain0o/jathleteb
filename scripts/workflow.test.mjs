import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertNoCloud,
  assertLocalDocker,
  localEnvironment,
  engine,
  daggerVersion,
  runDagger,
} from "./dagger-check.mjs";
import { verifyPr, withCommittedWorkspace } from "./verify-pr.mjs";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const verify = (options) =>
  verifyPr({
    withWorkspace: (_sha, _exec, run) => run("/committed/source"),
    ...options,
  });

const workflowDirectory = fileURLToPath(
  new URL("../.github/workflows/", import.meta.url),
);
const workflows = () =>
  Object.fromEntries(
    readdirSync(workflowDirectory)
      .filter((name) => /\.ya?ml$/.test(name))
      .map((name) => [
        name,
        readFileSync(join(workflowDirectory, name), "utf8"),
      ]),
  );

const triggers = {
  pull_request:
    /^(?:  )?pull_request:(?:\s|$)|^on:\s*\[.*\bpull_request\b.*\]/m,
  push: /^(?:  )?push:(?:\s|$)|^on:\s*\[.*\bpush\b.*\]/m,
};
const hasKey = (source, key) => triggers[key].test(source);

test("pull request workflows cancel superseded runs only for pull requests", () => {
  const files = workflows();
  for (const name of [
    "quality.yml",
    "pr-review.yml",
    "zizmor.yml",
    "unapprove-on-push.yml",
  ])
    assert.ok(Object.hasOwn(files, name), `missing workflow ${name}`);
  for (const [name, source] of Object.entries(files)) {
    if (!hasKey(source, "pull_request")) continue;
    const block = source.match(/^concurrency:\n(?:  .*\n)+/m)?.[0];
    assert.ok(block, `${name} needs a concurrency group`);
    assert.match(
      block,
      /^  group: .*github\.event\.pull_request\.number/m,
      `${name} must scope concurrency to the pull request`,
    );
    const runsOnPush = hasKey(source, "push");
    if (/^  cancel-in-progress: true$/m.test(block)) {
      assert.equal(
        runsOnPush,
        false,
        `${name} also runs on push, so cancellation must require a pull request`,
      );
    } else {
      assert.match(
        block,
        /^  cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}$/m,
        `${name} must cancel only pull request runs`,
      );
    }
  }
});

test("no workflow uses pull_request_target or hard-codes a self-hosted runner", () => {
  for (const [name, source] of Object.entries(workflows())) {
    assert.doesNotMatch(source, /pull_request_target/, name);
    const runners = source.match(/^\s*runs-on: .*$/gm) ?? [];
    assert.ok(runners.length > 0, `${name} needs a runs-on expression`);
    for (const line of runners) {
      assert.match(
        line,
        /^\s*runs-on: \$\{\{ vars\.CI_RUNNER && fromJSON\(vars\.CI_RUNNER\) \|\| '[^']+' \}\}$/,
        `${name} must use the switchable CI_RUNNER fallback`,
      );
      assert.doesNotMatch(line, /self-hosted/, name);
      assert.match(
        line,
        /\|\| 'ubuntu-/,
        `${name} must default to GitHub-hosted`,
      );
    }
  }
});

test("committed snapshots get an independent Git root and are removed on failure", () => {
  const calls = [];
  let workspace;
  assert.throws(
    () =>
      withCommittedWorkspace(
        "recorded-sha",
        (program, args) => calls.push([program, args]),
        (directory) => {
          workspace = directory;
          assert.ok(existsSync(workspace));
          assert.deepEqual(calls[0][1].slice(0, 2), [
            "archive",
            "--format=tar",
          ]);
          assert.equal(calls[0][1].at(-1), "recorded-sha");
          assert.deepEqual(calls.at(-1), [
            "git",
            ["-C", workspace, "init", "--quiet"],
          ]);
          throw new Error("snapshot check failed");
        },
      ),
    /snapshot check failed/,
  );
  assert.equal(existsSync(workspace), false);
});

test("local execution strips remote engines, credentials and external telemetry", () => {
  const env = localEnvironment({
    PATH: "/usr/bin",
    DAGGER_ENGINE: "cloud",
    DAGGER_CLOUD_TOKEN: "secret",
    DAGGER_CLOUD_ENGINE: "cloud",
    _EXPERIMENTAL_DAGGER_RUNNER_HOST: "tcp://remote",
    OTEL_EXPORTER_OTLP_ENDPOINT: "https://remote",
  });
  assert.equal(env.DAGGER_ENGINE, engine);
  assert.equal(env.DAGGER_LEAVE_OLD_ENGINE, "1");
  for (const key of [
    "DAGGER_CLOUD_TOKEN",
    "DAGGER_CLOUD_ENGINE",
    "_EXPERIMENTAL_DAGGER_RUNNER_HOST",
    "OTEL_EXPORTER_OTLP_ENDPOINT",
  ])
    assert.equal(env[key], undefined);
});

test("Cloud preflight fails closed for login, unknown commands and unreadable credentials", () => {
  assert.doesNotThrow(() =>
    assertNoCloud({
      status: 1,
      stdout: "not emitting\n  reason: no credential\n",
    }),
  );
  for (const result of [
    { status: 0, stdout: "emitting\n" },
    { status: 1, stdout: "unknown command\n" },
    {
      status: 1,
      stdout: "not emitting\n  reason: cannot read the credential\n",
    },
    {
      status: 1,
      stdout: "not emitting\n  reason: logged in, but no org is selected\n",
    },
  ])
    assert.throws(() => assertNoCloud(result));
});

test("remote Docker contexts cannot run laptop checks", () => {
  assert.doesNotThrow(() =>
    assertLocalDocker("unix:///Users/example/.docker/run/docker.sock"),
  );
  for (const endpoint of [
    "ssh://remote",
    "tcp://remote:2376",
    "http://remote",
    "",
    undefined,
  ])
    assert.throws(() => assertLocalDocker(endpoint));
});

test("Dagger wrapper propagates failed checks and always uses the local engine", () => {
  const calls = [];
  const run = (program, args) => {
    calls.push([program, args]);
    if (args[0] === "version")
      return { status: 0, stdout: `version:     ${daggerVersion}\n` };
    if (program === "docker")
      return { status: 0, stdout: "unix:///var/run/docker.sock\n" };
    if (args[0] === "cloud")
      return { status: 1, stdout: "not emitting\n  reason: no credential\n" };
    return { status: 1 };
  };
  assert.throws(() => runDagger({ run }), /checks failed/);
  assert.deepEqual(calls.at(-1), [
    "dagger",
    ["check", `--engine=${engine}`, "--progress=plain"],
  ]);
});

function prHarness({
  dirty = false,
  pushed = true,
  remoteFailed = false,
} = {}) {
  const statuses = [];
  let sha = "a".repeat(40);
  const exec = (program, args, options) => {
    if (program === "git") {
      if (args[0] === "status") return dirty ? " M src/App.tsx" : "";
      if (args[0] === "rev-parse") return sha;
      if (args[0] === "branch") return "codex/example";
      if (args[0] === "ls-remote")
        return `${pushed ? sha : "b".repeat(40)}\trefs/heads/codex/example`;
    }
    if (args[0] === "repo")
      return JSON.stringify({ nameWithOwner: "owner/repo" });
    if (args[0] === "api") {
      statuses.push({ endpoint: args[1], ...JSON.parse(options.input) });
      return "";
    }
    if (args[1] === "view")
      return JSON.stringify({
        number: 3,
        url: "https://github.com/owner/repo/pull/3",
        headRefOid: sha,
        headRefName: "codex/example",
        isCrossRepository: false,
        state: "OPEN",
      });
    if (args.includes("--watch")) {
      if (remoteFailed) throw new Error("remote CI failed");
      return "";
    }
    if (args.includes("--json"))
      return JSON.stringify([{ name: "build", bucket: "pass" }]);
    throw new Error(`Unexpected mock command ${program} ${args}`);
  };
  return {
    exec,
    statuses,
    changeCommit: () => {
      sha = "b".repeat(40);
    },
  };
}

test("dirty or unpushed changes never publish a status or run checks", () => {
  for (const options of [{ dirty: true }, { pushed: false }]) {
    const h = prHarness(options);
    assert.throws(() =>
      verify({ exec: h.exec, checks: () => assert.fail("must not run") }),
    );
    assert.deepEqual(h.statuses, []);
  }
});

test("failed checks or a changed commit publish failure, never success", () => {
  for (const change of [false, true]) {
    const h = prHarness();
    assert.throws(() =>
      verify({
        exec: h.exec,
        checks: () => {
          if (change) h.changeCommit();
          else throw new Error("pipeline failed");
        },
      }),
    );
    assert.deepEqual(
      h.statuses.map((s) => s.state),
      ["pending", "failure"],
    );
    assert.ok(h.statuses.every((s) => s.endpoint.endsWith("a".repeat(40))));
  }
});

test("successful local checks are attached to their exact commit", () => {
  const h = prHarness();
  verify({
    exec: h.exec,
    checks: ({ workspace }) => assert.equal(workspace, "/committed/source"),
  });
  assert.deepEqual(
    h.statuses.map((s) => s.state),
    ["pending", "success"],
  );
  assert.ok(
    h.statuses.every(
      (s) =>
        s.context === "dagger/local" && s.endpoint.endsWith("a".repeat(40)),
    ),
  );
});

test("remote CI failure fails the overall command even when local checks passed", () => {
  const h = prHarness({ remoteFailed: true });
  assert.throws(
    () => verify({ exec: h.exec, checks: () => {} }),
    /remote CI failed/,
  );
  assert.deepEqual(
    h.statuses.map((s) => s.state),
    ["pending", "success"],
  );
});

test("a missing GitHub build job cannot be reported as verified", () => {
  const h = prHarness();
  const exec = (program, args, options) =>
    args[1] === "checks" && !args.includes("--watch")
      ? "[]"
      : h.exec(program, args, options);
  assert.throws(
    () => verify({ exec, checks: () => {} }),
    /build checks are missing/,
  );
});
