# CI feedback loop

Adapted from [Owen Gretzinger's full CI article](https://x.com/owengretzinger/status/2116291924219060319) and [Linear's engineering report](https://linear.app/now/ci-bottleneck-reworked), read on 2026-11-03. The principle applied here is to measure the critical path, preserve correctness, and avoid paying repeated setup costs. The article's 20x result is not a result for this repository.

## Measurements and decisions

The initial read-only GitHub sample covered 20 successful Website checks jobs, observed 2026-11-03. Nearest-rank median job elapsed time was 70 seconds (p95 81); workflow-created-to-job-start time was 3 seconds (p95 13). Median setup steps totalled 15 seconds and checking steps 45 seconds. These category medians do not add up to the elapsed median. The profiler retains each run/commit and reports timestamp gaps as `other`; its queue metric includes dispatch delay and is not pure runner allocation time. Failed, cancelled and incomplete runs are excluded from timing percentiles, so this is not a reliability report.

The latest comparable PR baseline was [run 41615912322](https://github.com/Zain0o/jathleteb/actions/runs/41615912322): 53 seconds for the job, including 36 seconds in platform tests, 6 installing packages, and 2 building. The larger sample includes older commits with different test suites; it is context, not a controlled before/after comparison.

A separate disposable local Node 24 container used two CPU equivalents and 3 GiB RAM, with only the source allowlist copied in. Platform test concurrency 1 took 21.51/21.81 seconds; concurrency 2 took 20.33/20.62 seconds. A prior concurrency-4 attempt failed four worker files under this cap. Its cause was not conclusively diagnosed. These ARM-container measurements do not establish GitHub x64 performance. That initial all-PGlite experiment did not justify a scheduler change. The later native-PostgreSQL experiment below supports two isolated workers specifically for hosted CI.

| Article idea                 | Decision for Jathleteb                                                                                                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Faster paid runners          | Keep existing runners: observed queueing is small. No new paid service or billing change.                                                                                            |
| Replace ESLint with Oxlint   | No ESLint pipeline exists to replace; do not add a tool solely for a benchmark.                                                                                                      |
| Faster typechecker           | Already TypeScript 7. Keep the compiler until equivalent coverage and worthwhile gains are measured.                                                                                 |
| More shards / shared workers | Keep process isolation and the full suite. Hosted PostgreSQL fixtures use two workers following the measured follow-up below; local Dagger keeps its original scheduling.            |
| Fix dependency setup         | Keep npm's package cache and feature-branch push runs, which already seed the target branch cache. Disable install-time auditing because the explicit fresh audit remains mandatory. |
| Parallel checks              | Local Dagger already runs independent checks concurrently. Do not race the build (which recreates `dist`) with static tests that use it.                                             |
| Run only affected tests      | This is a small single app. Keep every existing required check; add no skip path or stale-success reuse.                                                                             |
| Check before pushing         | Add a read-only changed-file formatting and full typecheck gate. It checks the pushed HEAD and refuses dirty/mismatched checkouts.                                                   |
| Avoid wasted feedback        | Cancel superseded runs for the same PR. Protected branch push checks remain uncancelled. Bound jobs to ten minutes.                                                                  |

## Native PostgreSQL follow-up

The next investigation located the dominant cost in repeated embedded database startup: merged-branch run [41618487091](https://github.com/Zain0o/jathleteb/actions/runs/41618487091) took 79 seconds, of which 56 were platform tests. A CI-only disposable PostgreSQL 17 service now runs ordinary account, coaching, platform and static fixtures through the existing production database adapter. Every fixture creates and drops its own generated schema. Release tests use their existing PostgreSQL option. Persistence and migration tests still exercise fresh PGlite directories explicitly.

The required local Dagger platform check retains the complete PGlite suite, including the new fixture-isolation regression; its separate real-PostgreSQL concurrency check is also retained. GitHub runs the same behavioral tests against PostgreSQL. No assertions, process isolation, crypto parameters, migrations, audits or release gates are removed. There is no production/server-code change.

Initial alternating comparisons ran the same 61 tests in pinned Node 24, with one test-file worker, a two-CPU/3-GiB Node container and a separate disposable PostgreSQL service: PGlite took 21.51/21.48 seconds and PostgreSQL 9.56/9.65 seconds. Both variants passed. These are local ARM container test-step timings, not end-to-end GitHub measurements; service initialization and different runner hardware must be included before claiming an overall CI gain. Two additional isolation/connection-guard cases were added afterward.

A follow-up with all 63 tests pinned both containers to the same two CPU cores: PGlite took 23.51 seconds, PostgreSQL 9.95 seconds; both passed. This includes the new fixture safety cases. The profiler categorizes GitHub service initialization as setup and service teardown as cleanup, so the cost of the database service remains visible in the final hosted comparison.

`PLATFORM_TEST_DATABASE_URL` is only for an explicit disposable local service (`127.0.0.1`, `localhost`, or the local container alias `postgres`). Query parameters and fragments are rejected so a URL cannot override its host or schema. The helper never reads `DATABASE_URL` or loads `.env`. With no explicit test URL, local tests retain in-memory PGlite. A configured but unavailable PostgreSQL service fails the run rather than silently falling back. Never supply an application or provider database URL.

## Two-worker hosted follow-up

After native PostgreSQL landed, the full hosted jobs passed in [62 seconds](https://github.com/Zain0o/jathleteb/actions/runs/41626239793) and [57 seconds](https://github.com/Zain0o/jathleteb/actions/runs/41626427268). Platform tests took 24/25 seconds; the latter job also spent 9 seconds starting its database and 12 installing dependencies.

Rebenchmarking all 63 tests with pinned Node 24, both containers on the same two CPU cores and a 3-GiB limit on the Node container gave:

| Isolated test-file workers | Local platform suite seconds | Outcome                                  |
| -------------------------- | ---------------------------- | ---------------------------------------- |
| 1                          | 9.87, 9.87                   | All 63 tests passed in both runs         |
| 2                          | 6.31, 6.41                   | All 63 tests passed in both runs         |
| 3                          | 7.24                         | All 63 tests passed, but slower than two |

Only the GitHub platform step uses `scripts/platform-ci.mjs`, which reads the canonical npm script's file list and places `--test-concurrency=2` before those files. This retains Node's separate process per file. Node 24 can accept a trailing option without enforcing it, so the workflow regression measures six real child processes, checks that at most two run together, confirms every file ran, and verifies a failing test fails the runner. The production app, database setup/cleanup, platform assertions, crypto work factors, local Dagger scheduling and required checks are unchanged. These local results predict a shorter test step, but hosted job timings must include service/setup overhead and runner variability before claiming another overall improvement.

## Vercel preview build skipping

Root `vercel.json` wires `ignoreCommand` to `scripts/vercel-ignore-build.mjs` (Vercel Ignored Build Step: exit 0 skips the build, exit 1 builds). Production is never skipped: if `VERCEL_ENV` is `production` or `VERCEL_GIT_COMMIT_REF` is `main`, the script exits 1 before any other check.

For preview builds the script skips when the branch starts with `dependabot/`, or when every file changed between the merge base with the PR base (`origin/$VERCEL_GIT_PULL_REQUEST_BASE`, or `origin/main` when no PR base is set) and `HEAD` is under `.github/`, under `docs/`, or is a `*.md` file anywhere. Any other changed path, mixed diffs, renames out of runtime paths, an unavailable base ref or merge base (including shallow clones), a git failure, an empty diff and unexpected errors all exit 1 so the build runs by default. The script logs the skip or build reason. Unit tests in `scripts/vercel-ignore-build.test.mjs` run under `npm run test:workflow`.

Gate rule: for CI-only, docs-only and Dependabot PRs, the Vercel preview status is not required, and a missing, "Canceled by Ignored Build Step" or rate-limited Vercel status does not block the gate. Production builds on `main` still run and must be checked after merge.

## Hosted Actions billing block (15–16 December 2026)

On 15 December 2026, four pull request runs (`49644882752`, `49644882808`, `49643030120`, `49643030062`) failed before any step ran. Every failed job had `steps: []` and no log; the check-run annotation said: "The job was not started because recent account payments have failed or your spending limit needs to be increased. Please check the 'Billing & plans' section in your settings." No repository code ran.

PR #114 added the switchable `runs-on: ${{ vars.CI_RUNNER && fromJSON(vars.CI_RUNNER) || 'ubuntu-latest' }}` expression (with `ubuntu-slim` for review jobs), so every job can move to self-hosted runners through the repository variable alone. No workflow uses `pull_request_target`.

Decision (16 December 2026): keep GitHub-hosted runners as the default; do not set `CI_RUNNER`. The repository became public on 15 December at 22:43 UTC, hosted Actions resumed with successful pull request and `main` runs on 16 December, and the self-hosted fallback is only permitted while the repository is private. `CI_RUNNER` is unset and the `zain-pc-jathleteb-1` runner is offline. Billing and spending limits are account settings and were not changed from the repository or an agent.

Superseded pull request runs are cancelled (PR-only `concurrency` with `cancel-in-progress`) in `quality.yml`, `pr-review.yml`, `zizmor.yml` and `unapprove-on-push.yml`; pushes to `main` are never cancelled. `unapprove-on-push.yml` cancels only earlier removals for the same pull request. `scripts/workflow.test.mjs` checks these workflow properties and the absence of `pull_request_target`.

## Commands

```sh
npm run check:quick
npm run hooks:install
npm run ci:profile -- 20
# The article suggests a broader history audit; up to 150 runs are supported:
npm run ci:profile -- 150
# Run only in a disposable environment; this executes the full platform suite repeatedly:
npm run ci:benchmark
# Explicit candidate worker counts:
npm run ci:benchmark -- 1 2 4
```

`ci:profile` needs authenticated `gh` access and only reads run/job metadata. It emits JSON with observation time, run IDs, commits, step timings and median/p95 values. No GitHub token is stored in the report. Compare similar events, runner types, dependency states and test counts before claiming improvement.

`hooks:install` is explicit per checkout. It sets this repository's local `core.hooksPath` to `.githooks` and makes the hook executable. It refuses to overwrite another configured hook directory or disable any existing executable default hook. Use `npm run check:quick` manually if an existing hook needs integration. Annotated tags are resolved to their underlying commits before checking HEAD. The hook does not reformat files, run the full platform suite, or replace independent review, Dagger, GitHub checks or protected-branch rules. A missing base ref/dependency or an unknown pushed tip fails with an error; refresh/install it and rerun.

Dagger continues to run only through the laptop wrapper. Its pinned engine, fresh advisory nonce, source allowlist, credential exclusions, exact-commit verification, required `build` context and independent review evidence are unchanged. No Dagger Cloud configuration or GitHub Dagger runner is introduced.
