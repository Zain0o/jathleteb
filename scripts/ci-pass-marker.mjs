import { createHash } from "node:crypto";
import {
  appendFileSync,
  lstatSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_JOB = "build";
export const DEFAULT_RUNNER_LABEL = "ubuntu-latest";
export const INPUT_FILES = [
  "package-lock.json",
  "package.json",
  ".github/workflows/quality.yml",
];
export const INPUT_DIRECTORIES = ["api-tests", "server", "src", "scripts"];

const taggedHash = (tag, value) =>
  createHash("sha256").update(`${tag}\0`).update(value).digest("hex");

function collectDirectory(cwd, relativeDirectory) {
  const absoluteDirectory = join(cwd, ...relativeDirectory.split("/"));
  let entries;
  try {
    entries = readdirSync(absoluteDirectory, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  entries.sort((left, right) =>
    left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
  );
  const files = [];
  for (const entry of entries) {
    const relativePath = `${relativeDirectory}/${entry.name}`;
    const absolutePath = join(absoluteDirectory, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectDirectory(cwd, relativePath));
    } else if (entry.isFile()) {
      files.push({
        path: relativePath,
        hash: taggedHash("file", readFileSync(absolutePath)),
      });
    } else if (entry.isSymbolicLink()) {
      files.push({
        path: relativePath,
        hash: taggedHash("symlink", readlinkSync(absolutePath)),
      });
    }
  }
  return files;
}

export function inputManifest(cwd = process.cwd()) {
  const entries = [];
  for (const relativePath of INPUT_FILES) {
    const absolutePath = join(cwd, ...relativePath.split("/"));
    let hash;
    try {
      const stat = lstatSync(absolutePath);
      if (stat.isFile()) hash = taggedHash("file", readFileSync(absolutePath));
      else if (stat.isSymbolicLink())
        hash = taggedHash("symlink", readlinkSync(absolutePath));
      else hash = taggedHash("unsupported", String(stat.mode));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      hash = taggedHash("missing", "");
    }
    entries.push({ path: relativePath, hash });
  }
  for (const relativeDirectory of INPUT_DIRECTORIES) {
    entries.push(...collectDirectory(cwd, relativeDirectory));
  }
  entries.sort((left, right) =>
    left.path < right.path ? -1 : left.path > right.path ? 1 : 0,
  );
  return entries;
}

export function computeKey({
  cwd = process.cwd(),
  job = DEFAULT_JOB,
  nodeVersion = process.version,
  runnerLabel = DEFAULT_RUNNER_LABEL,
} = {}) {
  if (!job || !nodeVersion || !runnerLabel)
    throw new Error(
      "job, nodeVersion and runnerLabel are required for the pass marker key.",
    );
  const manifest = inputManifest(cwd);
  const hash = createHash("sha256");
  hash.update(`${job}\0${nodeVersion}\0${runnerLabel}\0`);
  for (const { path, hash: fileHash } of manifest) {
    hash.update(`${path}\0${fileHash}\n`);
  }
  return hash.digest("hex");
}

export function markerName(key) {
  return `ci-pass-${key}`;
}

function githubHeaders(token) {
  return {
    accept: "application/vnd.github+json",
    authorization: `Bearer ${token}`,
    "x-github-api-version": "2022-11-28",
  };
}

export function isLiveMarker(
  artifact,
  name,
  { now = Date.now(), repositoryId } = {},
) {
  if (!artifact || artifact.name !== name) return false;
  const run = artifact.workflow_run;
  if (
    !run ||
    !Number.isInteger(run.id) ||
    !Number.isInteger(run.repository_id) ||
    !Number.isInteger(run.head_repository_id) ||
    run.repository_id !== run.head_repository_id
  )
    return false;
  if (
    repositoryId !== undefined &&
    repositoryId !== null &&
    String(repositoryId) !== "" &&
    Number(repositoryId) !== run.repository_id
  )
    return false;
  if (artifact.expired === true) return false;
  if (artifact.expires_at) {
    const expiresAt = Date.parse(artifact.expires_at);
    if (Number.isFinite(expiresAt) && expiresAt <= now) return false;
  }
  return true;
}

async function isTrustedRun({
  artifact,
  repository,
  token,
  baseUrl,
  fetchImpl,
  repositoryId,
}) {
  const response = await fetchImpl(
    `${baseUrl}/repos/${repository}/actions/runs/${artifact.workflow_run.id}`,
    { headers: githubHeaders(token) },
  );
  if (!response.ok)
    throw new Error(`GitHub workflow run API returned ${response.status}.`);
  const run = await response.json();
  if (
    !run ||
    run.id !== artifact.workflow_run.id ||
    run.repository?.full_name !== repository ||
    run.head_repository?.full_name !== repository ||
    !Number.isInteger(run.repository?.id) ||
    run.repository.id !== run.head_repository?.id ||
    (repositoryId !== undefined &&
      repositoryId !== null &&
      String(repositoryId) !== "" &&
      Number(repositoryId) !== run.repository.id) ||
    !["push", "pull_request"].includes(run.event) ||
    run.path !== ".github/workflows/quality.yml" ||
    run.name !== "Website checks" ||
    run.conclusion !== "success" ||
    run.head_sha !== artifact.workflow_run.head_sha ||
    run.head_branch !== artifact.workflow_run.head_branch
  )
    return false;
  return true;
}

export async function hasPassMarker({
  name,
  repository,
  token,
  apiUrl = "https://api.github.com",
  fetchImpl = globalThis.fetch,
  perPage = 100,
  repositoryId,
}) {
  if (!name || !repository || !token)
    throw new Error(
      "name, repository and token are required to look up a pass marker.",
    );
  if (typeof fetchImpl !== "function")
    throw new Error(
      "A fetch implementation is required to look up a pass marker.",
    );
  const baseUrl = apiUrl.replace(/\/$/, "");
  for (let page = 1; page <= 50; page++) {
    const url = new URL(`${baseUrl}/repos/${repository}/actions/artifacts`);
    url.searchParams.set("name", name);
    url.searchParams.set("per_page", String(perPage));
    url.searchParams.set("page", String(page));
    const response = await fetchImpl(url, {
      headers: githubHeaders(token),
    });
    if (!response.ok)
      throw new Error(`GitHub artifacts API returned ${response.status}.`);
    const body = await response.json();
    const artifacts = Array.isArray(body?.artifacts) ? body.artifacts : [];
    for (const artifact of artifacts) {
      if (!isLiveMarker(artifact, name, { repositoryId })) continue;
      if (
        await isTrustedRun({
          artifact,
          repository,
          token,
          baseUrl,
          fetchImpl,
          repositoryId,
        })
      )
        return true;
    }
    const total = Number.isInteger(body?.total_count)
      ? body.total_count
      : artifacts.length;
    if (!artifacts.length || page * perPage >= total) return false;
  }
  return false;
}

export function markerRecord({ key, job, nodeVersion, runnerLabel }) {
  return {
    name: markerName(key),
    key,
    job,
    nodeVersion,
    runnerLabel,
  };
}

export function writeMarkerFile(path, record) {
  writeFileSync(
    resolve(path),
    `${JSON.stringify({ ...record, createdAt: new Date().toISOString() }, null, 2)}\n`,
  );
}

function writeOutputs(outputs, env, stdout) {
  const lines = Object.entries(outputs).map(
    ([key, value]) => `${key}=${value}`,
  );
  if (env.GITHUB_OUTPUT)
    appendFileSync(resolve(env.GITHUB_OUTPUT), `${lines.join("\n")}\n`);
  for (const line of lines) stdout(line);
}

export async function runCli(
  args,
  env = process.env,
  {
    cwd = process.cwd(),
    fetchImpl = globalThis.fetch,
    stdout = console.log,
  } = {},
) {
  const options = {
    job: env.CI_JOB || DEFAULT_JOB,
    nodeVersion: env.CI_NODE_VERSION || process.version,
    runnerLabel: env.CI_RUNNER_LABEL || DEFAULT_RUNNER_LABEL,
  };
  const command = args[0];
  if (command === "check") {
    const key = computeKey({ cwd, ...options });
    const name = markerName(key);
    let hit = false;
    try {
      hit = await hasPassMarker({
        name,
        repository: env.GITHUB_REPOSITORY,
        token: env.GITHUB_TOKEN,
        apiUrl: env.GITHUB_API_URL || "https://api.github.com",
        fetchImpl,
        repositoryId: env.GITHUB_REPOSITORY_ID,
      });
    } catch (error) {
      stdout(
        `ci-pass-marker: lookup failed, running full checks (${error.message})`,
      );
    }
    writeOutputs({ key, name, hit: String(hit) }, env, stdout);
    stdout(`ci-pass-marker: ${hit ? "hit" : "miss"} ${name}`);
    return 0;
  }
  if (command === "write") {
    const path = args[1];
    const key = args[2];
    if (!path || !/^[a-f0-9]{64}$/.test(key || ""))
      throw new Error("Usage: ci-pass-marker.mjs write PATH KEY");
    const record = markerRecord({ key, ...options });
    writeMarkerFile(path, record);
    stdout(`ci-pass-marker: wrote ${record.name}`);
    return 0;
  }
  throw new Error("Usage: ci-pass-marker.mjs check | write PATH KEY");
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    process.exitCode = await runCli(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
