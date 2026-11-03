# CI feedback loop

Adapted from [Owen Gretzinger's full CI article](https://x.com/owengretzinger/status/2116291924219060319) and [Linear's engineering report](https://linear.app/now/ci-bottleneck-reworked), read on 2026-11-03. The principle applied here is to measure the critical path, preserve correctness, and avoid paying repeated setup costs. The article's 20x result is not a result for this repository.

## Measurements and decisions

The initial read-only GitHub sample covered 20 successful Website checks jobs, observed 2026-11-03. Nearest-rank median job elapsed time was 70 seconds (p95 81); workflow-created-to-job-start time was 3 seconds (p95 13). Median setup steps totalled 15 seconds and checking steps 45 seconds. These category medians do not add up to the elapsed median. The profiler retains each run/commit and reports timestamp gaps as `other`; its queue metric includes dispatch delay and is not pure runner allocation time. Failed, cancelled and incomplete runs are excluded from timing percentiles, so this is not a reliability report.

The latest comparable PR baseline was [run 41615912322](https://github.com/Zain0o/jathleteb/actions/runs/41615912322): 53 seconds for the job, including 36 seconds in platform tests, 6 installing packages, and 2 building. The larger sample includes older commits with different test suites; it is context, not a controlled before/after comparison.

A separate disposable local Node 24 container used two CPU equivalents and 3 GiB RAM, with only the source allowlist copied in. Platform test concurrency 1 took 21.51/21.81 seconds; concurrency 2 took 20.33/20.62 seconds. A prior concurrency-4 attempt failed four worker files under this cap. Its cause was not conclusively diagnosed. These ARM-container measurements do not establish GitHub x64 performance. The small passing difference does not justify a scheduler change; retain Node's default scheduling and per-file isolation.

| Article idea                 | Decision for Jathleteb                                                                                                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Faster paid runners          | Keep existing runners: observed queueing is small. No new paid service or billing change.                                                                                            |
| Replace ESLint with Oxlint   | No ESLint pipeline exists to replace; do not add a tool solely for a benchmark.                                                                                                      |
| Faster typechecker           | Already TypeScript 7. Keep the compiler until equivalent coverage and worthwhile gains are measured.                                                                                 |
| More shards / shared workers | Keep process isolation and the full suite. The constrained concurrency experiment gave no compelling gain.                                                                           |
| Fix dependency setup         | Keep npm's package cache and feature-branch push runs, which already seed the target branch cache. Disable install-time auditing because the explicit fresh audit remains mandatory. |
| Parallel checks              | Local Dagger already runs independent checks concurrently. Do not race the build (which recreates `dist`) with static tests that use it.                                             |
| Run only affected tests      | This is a small single app. Keep every existing required check; add no skip path or stale-success reuse.                                                                             |
| Check before pushing         | Add a read-only changed-file formatting and full typecheck gate. It checks the pushed HEAD and refuses dirty/mismatched checkouts.                                                   |
| Avoid wasted feedback        | Cancel superseded runs for the same PR. Protected branch push checks remain uncancelled. Bound jobs to ten minutes.                                                                  |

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
