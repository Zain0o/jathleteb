import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const daggerVersion = "v1.0.0-beta.23";
export const engine = `image+docker://registry.dagger.io/engine:${daggerVersion}`;

// Never inherit remote engine selectors, Cloud tokens or external trace exporters.
// The preflight also rejects credentials stored by a separate global dagger login.
export function localEnvironment(parent = process.env) {
  const env = Object.fromEntries(
    Object.entries(parent).filter(
      ([key]) => !/^(DAGGER_|_EXPERIMENTAL_DAGGER_|OTEL_)/.test(key),
    ),
  );
  return {
    ...env,
    DAGGER_ENGINE: engine,
    DAGGER_LEAVE_OLD_ENGINE: "1",
    DO_NOT_TRACK: "1",
    NO_COLOR: "1",
  };
}

export function assertNoCloud(result) {
  if (
    result.status !== 1 ||
    !/^not emitting\r?\n\s+reason: no credential\r?\n/m.test(
      result.stdout ?? "",
    )
  ) {
    throw new Error(
      "Stopped: Dagger Cloud tracing could not be confirmed off. This repo requires a local installation without Cloud credentials.",
    );
  }
}

export function assertLocalDocker(endpoint) {
  if (typeof endpoint !== "string" || !endpoint.startsWith("unix:///")) {
    throw new Error(
      "Stopped: checks require a local Docker Unix socket, not a remote Docker context or host.",
    );
  }
}

export function runDagger({
  workspace = root,
  list = false,
  run = spawnSync,
  env = localEnvironment(),
} = {}) {
  const workspaceRoot = resolve(workspace);
  const options = { cwd: workspaceRoot, env: { ...env }, encoding: "utf8" };
  const version = run("dagger", ["version"], options);
  if (
    version.status !== 0 ||
    !new RegExp(
      `^version:?\\s+${daggerVersion.replaceAll(".", "\\.")}(?:\\s|$)`,
      "m",
    ).test(version.stdout ?? "")
  ) {
    throw new Error(
      `Install Dagger ${daggerVersion}; see docs/LOCAL_CHECKS.md.`,
    );
  }
  // Docker itself can point at another computer. Resolve and freeze its endpoint
  // before starting Dagger, so even an image+docker engine stays on this laptop.
  let endpoint = env.DOCKER_HOST;
  if (env.DOCKER_CONTEXT || !endpoint) {
    const context = run(
      "docker",
      [
        "context",
        "inspect",
        ...(env.DOCKER_CONTEXT ? [env.DOCKER_CONTEXT] : []),
        "--format",
        "{{.Endpoints.docker.Host}}",
      ],
      options,
    );
    if (context.status !== 0)
      throw new Error(
        "Unable to inspect the Docker context. Start Docker Desktop.",
      );
    endpoint = context.stdout?.trim();
  }
  assertLocalDocker(endpoint);
  delete options.env.DOCKER_CONTEXT;
  options.env.DOCKER_HOST = endpoint;
  const docker = run(
    "docker",
    ["info", "--format", "{{.ServerVersion}}"],
    options,
  );
  if (docker.status !== 0)
    throw new Error("Start Docker Desktop before running local checks.");
  assertNoCloud(run("dagger", ["cloud", "traces", "status"], options));
  mkdirSync(resolve(workspaceRoot, ".dagger"), { recursive: true });
  // Invalidate advisory results, including Dagger's inner exec cache, every run.
  writeFileSync(
    resolve(workspaceRoot, ".dagger/local-run-id"),
    `${randomUUID()}\n`,
    {
      mode: 0o600,
    },
  );
  console.log("Dagger: local Docker engine; Cloud tracing off.");
  const result = run(
    "dagger",
    [
      "check",
      ...(list ? ["--list"] : []),
      `--engine=${engine}`,
      "--progress=plain",
    ],
    {
      ...options,
      stdio: "inherit",
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(
      `Local Dagger checks failed (${result.signal ?? result.status}).`,
    );
  assertNoCloud(run("dagger", ["cloud", "traces", "status"], options));
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const args = process.argv.slice(2);
    if (args.some((arg) => arg !== "--list"))
      throw new Error("Usage: npm run check:dagger [-- --list]");
    runDagger({ list: args.includes("--list") });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
