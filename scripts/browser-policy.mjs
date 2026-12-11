// Reviewed against Google's stable release feed on 2026-11-03. This is a
// minimum patch floor, not a claim that future Chrome releases need no updates.
export const minimumChromeVersion = "156.0.8078.79";

export function assertChromeVersion(version) {
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(version))
    throw new Error(`Unrecognised Chrome version: ${version}`);
  const parts = version.split(".").map(Number);
  const floor = minimumChromeVersion.split(".").map(Number);
  for (let i = 0; i < floor.length; i++) {
    if (parts[i] > floor[i]) return;
    if (parts[i] < floor[i])
      throw new Error(
        `Update installed Google Chrome to ${minimumChromeVersion} or newer before browser QA.`,
      );
  }
}

export function fixtureOrigin(value) {
  const url = new URL(value);
  if (
    url.protocol !== "http:" ||
    !["127.0.0.1", "localhost"].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error("Run this fixture against a plain local HTTP origin only.");
  return url.origin;
}

export function browserEnvironment(parent = process.env) {
  const keys = [
    "HOME",
    "PATH",
    "TMPDIR",
    "TEMP",
    "TMP",
    "SystemRoot",
    "WINDIR",
    "LANG",
    "LC_ALL",
    "TZ",
    "DISPLAY",
    "WAYLAND_DISPLAY",
    "XDG_RUNTIME_DIR",
  ];
  return Object.fromEntries(
    keys
      .filter((key) => parent[key] !== undefined)
      .map((key) => [key, parent[key]]),
  );
}

export function assertSandboxArguments(args) {
  if (
    !Array.isArray(args) ||
    args.some((arg) =>
      /^--(?:no-sandbox|disable-(?:setuid-sandbox|gpu-sandbox|seccomp-filter-sandbox|namespace-sandbox|sandbox))(?:=|$)/.test(
        arg,
      ),
    )
  )
    throw new Error("Browser launch contains sandbox-disabling arguments.");
}
