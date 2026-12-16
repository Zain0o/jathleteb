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
import {
  computeKey,
  hasPassMarker,
  markerName,
  runCli,
} from "./ci-pass-marker.mjs";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const verify = (options) =>
  verifyPr({
    withWorkspace: (_sha, _exec, run) => run("/committed/source"),
    ...options,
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

function writeMarkerFixture(root, file, content) {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function markerFixture(t) {
  const root = mkdtempSync(join(tmpdir(), "ci-pass-marker-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const files = {
    "package-lock.json": '{"lockfileVersion":3}\n',
    "package.json": '{"name":"fixture"}\n',
    ".github/workflows/quality.yml": "name: fixture\n",
    "api-tests/health.bru": "meta {\n  name: Health\n}\n",
    "server/app.mjs": "export const server = 1;\n",
    "src/App.tsx": "export const App = () => null;\n",
    "scripts/helper.mjs": "export const helper = 1;\n",
    "README.md": "not a CI input\n",
  };
  for (const [file, content] of Object.entries(files)) {
    writeMarkerFixture(root, file, content);
  }
  return root;
}

test("pass marker keys change with every input, Node, runner, job and workflow change", (t) => {
  const root = markerFixture(t);
  const options = {
    cwd: root,
    job: "build",
    nodeVersion: "v24.0.0",
    runnerLabel: "ubuntu-latest",
  };
  const base = computeKey(options);
  assert.match(base, /^[a-f0-9]{64}$/);
  const changes = [
    ["package-lock.json", '{"lockfileVersion":3,"changed":true}\n'],
    ["package.json", '{"name":"fixture","changed":true}\n'],
    ["api-tests/health.bru", "meta {\n  name: Changed\n}\n"],
    ["server/app.mjs", "export const server = 2;\n"],
    ["src/App.tsx", "export const App = () => 1;\n"],
    ["scripts/helper.mjs", "export const helper = 2;\n"],
    [".github/workflows/quality.yml", "name: fixture changed\n"],
    ["src/new-file.ts", "export const added = true;\n"],
  ];
  for (const [file, content] of changes) {
    const path = join(root, file);
    const existed = existsSync(path);
    const original = existed ? readFileSync(path) : undefined;
    writeMarkerFixture(root, file, content);
    assert.notEqual(computeKey(options), base, `${file} change must miss`);
    if (existed) writeFileSync(path, original);
    else rmSync(path);
  }
  writeMarkerFixture(root, "README.md", "still not a CI input\n");
  assert.equal(computeKey(options), base);
  const packagePath = join(root, "package.json");
  const originalPackage = readFileSync(packagePath);
  rmSync(packagePath);
  const missingKey = computeKey(options);
  writeMarkerFixture(root, "package.json", "missing");
  assert.notEqual(computeKey(options), missingKey);
  writeFileSync(packagePath, originalPackage);
  assert.equal(computeKey(options), base);
  assert.notEqual(
    computeKey({ ...options, nodeVersion: "v24.1.0" }),
    base,
    "Node version change must miss",
  );
  assert.notEqual(
    computeKey({ ...options, runnerLabel: "self-hosted" }),
    base,
    "runner label change must miss",
  );
  assert.notEqual(
    computeKey({ ...options, job: "review" }),
    base,
    "job change must miss",
  );
});

test("a live pass marker is a hit while expired, mismatched, fork or absent markers miss", async () => {
  const key = "a".repeat(64);
  const name = markerName(key);
  assert.equal(name, `ci-pass-${key}`);
  const sameRepoRun = {
    id: 9,
    repository_id: 42,
    head_repository_id: 42,
    head_branch: "el/example",
    head_sha: "b".repeat(40),
  };
  const runFixture = (overrides = {}) => ({
    id: 9,
    name: "Website checks",
    path: ".github/workflows/quality.yml",
    event: "pull_request",
    conclusion: "success",
    head_branch: sameRepoRun.head_branch,
    head_sha: sameRepoRun.head_sha,
    repository: { id: 42, full_name: "owner/repo" },
    head_repository: { id: 42, full_name: "owner/repo" },
    ...overrides,
  });
  const artifact = (overrides = {}) => ({
    name,
    expired: false,
    workflow_run: sameRepoRun,
    ...overrides,
  });
  const requests = [];
  const fetchWith =
    (artifacts, totalCount = artifacts.length, runOverrides = {}) =>
    async (url, init) => {
      const parsed = new URL(url);
      requests.push({ url: parsed, init });
      if (/\/actions\/runs\/\d+$/.test(parsed.pathname))
        return {
          ok: true,
          json: async () => runFixture(runOverrides),
        };
      return {
        ok: true,
        json: async () => ({ total_count: totalCount, artifacts }),
      };
    };
  const options = {
    name,
    repository: "owner/repo",
    token: "test-token",
    apiUrl: "https://api.github.com",
    repositoryId: "42",
    fetchImpl: fetchWith([artifact({ expired: true }), artifact()]),
  };
  assert.equal(await hasPassMarker(options), true);
  assert.equal(requests[0].url.pathname, "/repos/owner/repo/actions/artifacts");
  assert.equal(requests[0].url.searchParams.get("name"), name);
  assert.equal(requests[0].init.headers.authorization, "Bearer test-token");
  assert.equal(requests[1].url.pathname, "/repos/owner/repo/actions/runs/9");
  for (const artifacts of [
    [artifact({ expired: true })],
    [artifact({ name: "ci-pass-other" })],
    [
      artifact({
        workflow_run: { ...sameRepoRun, head_repository_id: 99 },
      }),
    ],
    [artifact({ workflow_run: undefined })],
    [artifact({ workflow_run: { ...sameRepoRun, repository_id: 7 } })],
    [],
  ]) {
    assert.equal(
      await hasPassMarker({
        ...options,
        fetchImpl: fetchWith(artifacts),
      }),
      false,
    );
  }
  for (const runOverrides of [
    { conclusion: "failure" },
    { path: ".github/workflows/other.yml" },
    { name: "Other checks" },
    { event: "workflow_dispatch" },
    { head_sha: "c".repeat(40) },
    { head_branch: "other/branch" },
    { head_repository: { id: 99, full_name: "owner/fork" } },
    { repository: { id: 7, full_name: "owner/repo" } },
  ]) {
    assert.equal(
      await hasPassMarker({
        ...options,
        fetchImpl: fetchWith([artifact()], 1, runOverrides),
      }),
      false,
      `run override ${JSON.stringify(runOverrides)} must miss`,
    );
  }
  const pages = [];
  const fetchPages = async (url) => {
    const parsed = new URL(url);
    if (/\/actions\/runs\/\d+$/.test(parsed.pathname))
      return { ok: true, json: async () => runFixture() };
    const page = Number(parsed.searchParams.get("page"));
    pages.push(page);
    return {
      ok: true,
      json: async () =>
        page === 1
          ? {
              total_count: 101,
              artifacts: Array.from({ length: 100 }, () => ({
                name: "unrelated",
                expired: false,
              })),
            }
          : { total_count: 101, artifacts: [artifact()] },
    };
  };
  assert.equal(
    await hasPassMarker({ ...options, fetchImpl: fetchPages }),
    true,
  );
  assert.deepEqual(pages, [1, 2]);
});

test("a pass marker hit skips only the expensive steps while audit always runs", () => {
  const workflow = readFileSync(
    new URL("../.github/workflows/quality.yml", import.meta.url),
    "utf8",
  );
  assert.match(
    workflow,
    /permissions:\s*\n\s*contents: read\s*\n\s*actions: read/,
  );
  const steps = workflowSteps(workflow);
  const find = (pattern) => {
    const found = steps.find((step) => pattern.test(step.text));
    assert.ok(found, `missing workflow step matching ${pattern}`);
    return found;
  };
  const marker = find(/ci-pass-marker\.mjs check/);
  assert.equal(marker.field("id"), "marker");
  const install = find(/npm ci --no-audit/);
  assert.match(
    install.text,
    /CI_PASS_HIT: \$\{\{ steps\.marker\.outputs\.hit \}\}/,
  );
  assert.match(
    install.text,
    /if \[\[ "\$CI_PASS_HIT" != "true" \]\]; then[\s\S]*docker run --detach[\s\S]*postgres_pid=\$!/,
    "PostgreSQL must start only on a miss while dependencies still install",
  );
  for (const pattern of [
    /node scripts\/platform-ci\.mjs/,
    /npm run test:postgres/,
    /npm run build\b/,
    /@usebruno\/cli/,
    /npm run check:guide-bundle/,
  ]) {
    const step = find(pattern);
    assert.match(
      step.field("if") ?? "",
      /steps\.marker\.outputs\.hit != 'true'/,
      `${step.name || pattern} must skip on a hit`,
    );
  }
  for (const pattern of [
    /npm run verify:content/,
    /npm run test:workflow/,
    /npm audit --audit-level=high/,
  ]) {
    const step = find(pattern);
    assert.doesNotMatch(
      step.field("if") ?? "",
      /steps\.marker\.outputs\.hit/,
      `${step.name || pattern} must still run on a hit`,
    );
  }
  assert.ok(
    steps.indexOf(marker) < steps.indexOf(find(/npm run verify:content/)),
    "the marker lookup must run before the remaining checks",
  );
});

test("failed checks never prepare or upload a pass marker", () => {
  const workflow = readFileSync(
    new URL("../.github/workflows/quality.yml", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(workflow, /continue-on-error/);
  const steps = workflowSteps(workflow);
  const indexOf = (pattern) => {
    const index = steps.findIndex((step) => pattern.test(step.text));
    assert.notEqual(index, -1, `missing workflow step matching ${pattern}`);
    return index;
  };
  const checks = [
    /npm ci --no-audit/,
    /npm run verify:content/,
    /node scripts\/platform-ci\.mjs/,
    /npm run test:postgres/,
    /npm run test:workflow/,
    /npm run build\b/,
    /@usebruno\/cli/,
    /npm run check:guide-bundle/,
    /npm audit --audit-level=high/,
  ].map(indexOf);
  const prepare = indexOf(/ci-pass-marker\.mjs write/);
  const upload = indexOf(/uses: actions\/upload-artifact@/);
  assert.ok(prepare > Math.max(...checks));
  assert.ok(upload > prepare);
  for (const index of [prepare, upload]) {
    const condition = steps[index].field("if") ?? "";
    assert.match(condition, /success\(\)/);
    assert.match(condition, /steps\.marker\.outputs\.hit != 'true'/);
    assert.doesNotMatch(condition, /always\(\)|failure\(\)/);
  }
  assert.match(
    steps[upload].text,
    /name: \$\{\{ steps\.marker\.outputs\.name \}\}/,
  );
});

test("pass marker CLI reports hit and miss outputs and writes a marker file only on request", async (t) => {
  const root = markerFixture(t);
  const outputFile = join(root, "github-output");
  const markerFile = join(root, "ci-pass-marker.json");
  const options = {
    cwd: root,
    job: "build",
    nodeVersion: "v24.0.0",
    runnerLabel: "ubuntu-latest",
  };
  const key = computeKey(options);
  const name = markerName(key);
  const env = {
    CI_JOB: "build",
    CI_NODE_VERSION: "v24.0.0",
    CI_RUNNER_LABEL: "ubuntu-latest",
    GITHUB_TOKEN: "test-token",
    GITHUB_REPOSITORY: "owner/repo",
    GITHUB_REPOSITORY_ID: "42",
    GITHUB_API_URL: "https://api.github.com",
    GITHUB_OUTPUT: outputFile,
  };
  writeFileSync(outputFile, "");
  const code = await runCli(["check"], env, {
    cwd: root,
    fetchImpl: async (url) => {
      if (/\/actions\/runs\/\d+$/.test(new URL(url).pathname))
        return {
          ok: true,
          json: async () => ({
            id: 9,
            name: "Website checks",
            path: ".github/workflows/quality.yml",
            event: "pull_request",
            conclusion: "success",
            head_branch: "el/example",
            head_sha: "b".repeat(40),
            repository: { id: 42, full_name: "owner/repo" },
            head_repository: { id: 42, full_name: "owner/repo" },
          }),
        };
      return {
        ok: true,
        json: async () => ({
          total_count: 1,
          artifacts: [
            {
              name,
              expired: false,
              workflow_run: {
                id: 9,
                repository_id: 42,
                head_repository_id: 42,
                head_branch: "el/example",
                head_sha: "b".repeat(40),
              },
            },
          ],
        }),
      };
    },
    stdout: () => {},
  });
  assert.equal(code, 0);
  const hitOutput = readFileSync(outputFile, "utf8");
  const outputLines = hitOutput.split(/\r?\n/);
  assert.ok(outputLines.includes("hit=true"));
  assert.ok(outputLines.includes(`key=${key}`));
  assert.ok(outputLines.includes(`name=${name}`));
  assert.equal(existsSync(markerFile), false);

  writeFileSync(outputFile, "");
  assert.equal(
    await runCli(["check"], env, {
      cwd: root,
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({ total_count: 0, artifacts: [] }),
      }),
      stdout: () => {},
    }),
    0,
  );
  assert.match(readFileSync(outputFile, "utf8"), /hit=false/);
  assert.equal(existsSync(markerFile), false);

  assert.equal(
    await runCli(["write", markerFile, key], env, {
      cwd: root,
      stdout: () => {},
    }),
    0,
  );
  const written = JSON.parse(readFileSync(markerFile, "utf8"));
  assert.equal(written.key, key);
  assert.equal(written.name, name);
  assert.equal(written.job, "build");
  assert.equal(written.nodeVersion, "v24.0.0");
  assert.equal(written.runnerLabel, "ubuntu-latest");
});

function workflowSteps(workflow) {
  const steps = [];
  let current = null;
  let inSteps = false;
  for (const line of workflow.split(/\r?\n/)) {
    if (/^ {4}steps:\s*$/.test(line)) {
      inSteps = true;
      continue;
    }
    if (!inSteps) continue;
    if (/^ {0,4}\S/.test(line)) {
      inSteps = false;
      continue;
    }
    if (/^ {6}- /.test(line)) {
      current = { raw: [line] };
      steps.push(current);
    } else if (current) {
      current.raw.push(line);
    }
  }
  return steps.map(({ raw }) => {
    const text = raw.join("\n");
    const field = (name) => {
      const prefix = `${name}: `;
      const line = text
        .split(/\r?\n/)
        .map((candidate) => candidate.trimStart())
        .find((candidate) => candidate.startsWith(prefix));
      return line?.slice(prefix.length).trim();
    };
    return {
      text,
      field,
      name: field("name"),
      uses: field("uses"),
      if: field("if"),
    };
  });
}
