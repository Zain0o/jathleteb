# Laptop checks and pull requests

For quick feedback before pushing, run `npm run check:quick`. Install the optional checkout-local pre-push hook with `npm run hooks:install`. It checks changed-file formatting and the full TypeScript project without editing files. See [CI feedback loop](CI_FEEDBACK_LOOP.md) for the article-derived decisions, measured baseline, profiling and benchmark commands. These quick checks supplement all release gates below.

Dagger CLI **v1.0.0-beta.23** is installed locally. This follows the current [Dagger getting-started guide](https://docs.dagger.io/getting-started/); the beta uses `dagger.toml` and a small native Dang module. The Node 24 container is pinned by digest. The module does not need a generated SDK or third-party Dagger modules.

Start Docker Desktop, then run:

```sh
npm run check:dagger
# Discover checks without running them:
npm run check:dagger -- --list
```

For another laptop, review the [official installer](https://docs.dagger.io/getting-started/install/) and install the same version:

```sh
curl -fsSL https://dl.dagger.io/dagger/install.sh -o /tmp/dagger-install.sh
DAGGER_VERSION=1.0.0-beta.23 BIN_DIR=/opt/homebrew/bin sh /tmp/dagger-install.sh
```

The wrapper verifies the CLI version and Docker, rejects remote Docker endpoints, forces the local Docker engine, removes inherited Cloud/remote-engine and external telemetry variables, and requires Dagger to report **not emitting / no credential** before and after checking. It stops if another Dagger installation is logged into Cloud. It never logs you into or out of global accounts. Do not enable `dagger cloud checks on` or use a Cloud engine. No Dagger Cloud account is needed. Image downloads and npm registry access still require internet; execution and caching stay in local Docker. Existing Docker containers and older Dagger engines are preserved.

| Check    | Coverage                                                                   |
| -------- | -------------------------------------------------------------------------- |
| content  | Original product links, assets and visible copy                            |
| types    | TypeScript compiler                                                        |
| platform | Account, progress, payment, protected media and coaching tests             |
| postgres | Disposable local PostgreSQL: billing concurrency and recovery lock order   |
| build    | Production build, prerendering, headers and artifact security verification |
| audit    | Current npm advisories; high/critical findings fail                        |

The `postgres` check creates an isolated PostgreSQL 17 service inside local Dagger. It uses generated test schemas and no provider credentials. To run it directly against an already running disposable local PostgreSQL service, use `TEST_POSTGRES_URL=postgres://postgres@127.0.0.1:55433/postgres npm run test:postgres`; never point this at application data.

GitHub Website checks now provision a separate disposable PostgreSQL 17 service for platform fixtures. The existing `build` job still runs every platform assertion; fixture schemas are unique and removed afterward. The required local Dagger platform check continues running the full suite with PGlite, and migration/persistence tests explicitly retain fresh PGlite directories in both environments. Both GitHub and Dagger use `scripts/platform-ci.mjs` to cap platform test processes at two while running every file listed in `test:platform`. This keeps concurrent PGlite workers within laptop Docker memory alongside the other Dagger checks; uncapped workers caused an observed out-of-memory kill after the confirmation suite was added. This removes repeated embedded database setup from the hosted critical path while retaining both adapters' coverage. See the [measured follow-up](CI_FEEDBACK_LOOP.md#native-postgresql-follow-up). `PLATFORM_TEST_DATABASE_URL` and the existing `RELEASE_TEST_DATABASE_URL` may only name a disposable local test service; neither is an application/provider setting.

The #136 sign-in rate-limit acceptance criteria are checked over real HTTP by `npm run test:signin-limits`. The script starts local `server/index.mjs` processes on loopback ports against a unique disposable schema (or a throwaway PGlite directory when no database URL is set), seeds fixture accounts A, B and C, and exercises account lockout, cross-account isolation, known/unknown email parity, spoofed forwarding headers and the per-address backstop. It refuses any non-loopback database or HTTP target and inherits no provider secrets. Website checks runs it as its own step with `DATABASE_URL` set to the disposable CI PostgreSQL service; it needs no production host, real account or secret.

For the delayed-session browser regression, start the local frontend with `npm run dev`, then run `npm run test:session-ui`. It uses installed Google Chrome and Playwright WebKit with intercepted account API fixtures; no real accounts or payments are created. Install/update Google Chrome separately and install WebKit with `npx playwright install webkit`. Chrome must meet the minimum patch floor in `scripts/browser-policy.mjs` (156.0.8078.79, reviewed 2026-11-03 against Google's stable release feed). Missing or outdated Chrome fails before application content loads; there is no bundled Chromium fallback. Review this dated floor when Google publishes further security releases.

The browser regression covers the sample workspace opening and saving locally while the session lookup is still pending (with no API writes, and a reset on reload), late anonymous-session responses, profile saves completing after sign-out, keyboard skip-link focus, and automatic coach-verification email states, retry and deduplication in both Chrome and WebKit. The Chrome launch explicitly enables `chromiumSandbox` and checks the running browser's version and command line. Both browsers use temporary profiles and an allowlisted process environment; fixture HTTP requests are restricted to the exact local origin, service workers are blocked and WebSockets are closed. These are defense-in-depth controls, not an OS/network isolation boundary or protection against sandbox escape. The test remains a host process and is separate from the local Dagger container checks. Use a disposable VM/container with no host credentials or personal data when testing untrusted content/code. No VM isolation is provisioned by this command.

Unchanged work can use Dagger's local cache. The wrapper regenerates an ignored audit nonce on every invocation so registry advisories are refreshed even when the lockfile is unchanged. Always use the wrapper rather than raw `dagger check` for release verification. The app source is explicitly allowlisted; secrets, local account data, dependencies, deployment metadata and the accumulated archive are excluded. Tests create disposable sample data inside their container.

Run `npm run test:sweep-ui` against the same local frontend for coach-editor request ordering, attachment preservation, lesson positions, dashboard refresh ordering, weekly workout counts, repeat-workout drafts, workout-history paging (latest 10, then older sessions in batches) and phone route changes opening at the top of the page. It uses intercepted fixtures in Chrome and WebKit with the same browser policy and origin restrictions as `test:session-ui`; it creates no real accounts, payments or uploads.

Run `npm run test:plan-review-ui`, `npm run test:programme-ui` and `npm run test:trial-ui` against the same local frontend (port 5191) for the training intake, coach plan review, 12-week programme and free-trial views at 393 px and 1280 px. They use intercepted fixtures; the programme check reads the real imported programme content. `npm run test:security-ui` checks the coach authenticator code field (single input, paste and keyboard entry, error association) and primary-button press feedback with and without reduced motion; set `SCREENSHOT_DIR` to save desktop, phone and press-state screenshots.

## Workflow security audit (zizmor)

The `Workflow security audit` workflow (`.github/workflows/zizmor.yml`) runs zizmor 1.33.1 against the repository on pull requests and pushes to `main` that touch `.github/**`. It downloads the pinned release binary and verifies its SHA-256 before use, checks out with `persist-credentials: false`, runs with `contents: read`, and cancels stale pull-request runs. A path-filtered workflow cannot be a required check because pull requests that do not touch `.github/**` never start it.

To run the same audit locally, install the zizmor 1.33.1 release binary for your platform after verifying its SHA-256 against the GitHub release assets, then run:

```sh
zizmor --version # expect 1.33.1
zizmor --config .github/zizmor.yml --no-progress .
```

For example, on macOS arm64 (the CI workflow downloads and verifies `zizmor-x86_64-unknown-linux-gnu.tar.gz` with SHA-256 `3e6a301c7a820a2501915f5a9de8c0486da82bdec7965f068477538a98743d43`):

```sh
curl -sSfL -o /tmp/zizmor.tar.gz https://github.com/zizmorcore/zizmor/releases/download/v1.33.1/zizmor-aarch64-apple-darwin.tar.gz
echo "68516d45723aac36e9c87c47d56e8418009fcb919c6ceb44514d85b9d0c1c011  /tmp/zizmor.tar.gz" | shasum -a 256 -c -
tar -xzf /tmp/zizmor.tar.gz -C /tmp zizmor
/tmp/zizmor --config .github/zizmor.yml --no-progress .
```

A read-only `GH_TOKEN` enables the online audits (impostor commits and known-vulnerable actions); without it zizmor runs offline. Add `--pedantic` or `--persona auditor` only for a broader local cleanup pass.

The baseline in `.github/zizmor.yml` may only shrink: fix a new finding (pin the action, narrow permissions, set `persist-credentials: false`) instead of adding an ignore. Every ignore entry needs the workflow filename and line plus a written reason, and disabling an audit entirely is not allowed. The baseline also sets zizmor's `dependabot-cooldown` minimum to 2 days; both updaters in `.github/dependabot.yml` already use 7 days.

## Commit, push and verify

Work on a task branch and run local checks before committing. Push and open a PR against `main`, then:

```sh
npm run pr:verify
```

This requires an authenticated GitHub CLI (`gh`) with access to this private repository and permission to publish commit statuses. It rejects dirty, unpushed or changed commits. It exports the recorded commit with `git archive` into a temporary folder and checks that isolated snapshot, so temporary editor changes cannot contaminate the result. The folder is removed afterward. It posts `dagger/local` as pending, runs all checks, then posts success or failure on the exact PR commit. It subsequently waits for GitHub checks and explicitly requires the existing `build` job to pass. If remote CI fails, the local status remains an accurate local result and the command fails overall. There is no merge or deployment action in this helper.

`dagger/local` is a contributor's laptop attestation, visible in GitHub's PR checks. Existing Website checks continue independently in GitHub Actions; Dagger does not run there. Repository branch protection is not changed. Never treat this status as an independent reviewer approval or a tamper-proof service assertion. GitHub's contribution graph applies its own attribution and default-branch rules; pushing a feature branch alone does not guarantee a contribution square.

Run `npm run test:workflow` to check the automation's failure and status-reporting safeguards without contacting GitHub or Docker.

## Automatic shipping

The user authorizes merging reviewed changes into `main` once all checks pass. After committing and obtaining an independent local agent review, use:

```sh
npm run pr:ship -- --title "Describe the change" --body-file /tmp/pr.md --review-file /tmp/review.json
```

The review JSON must include `sha` (the exact committed head), `baseSha` (the current remote `main` commit), `reviewer`, `summary`, `verdict: "pass"` and `blockers: []`. Record the actual review outcome; a stale review or unresolved finding must stop shipping. The helper pushes the branch, creates/reuses its PR, publishes `review/local`, runs the existing exact-head verification and merges with a head-commit guard. Required GitHub approvals and branch protections still apply; it never uses an administrator bypass or fabricates a GitHub approval. It targets `main` and refuses to ship from `main` itself or to merge into the V1 snapshot (`V1-WEBSITE`).

The local review status is an agent-review attestation reported by the contributor, distinct from a GitHub human approval. The final merged `main` build and preview must also be verified before claiming delivery. Dagger stays local throughout.
