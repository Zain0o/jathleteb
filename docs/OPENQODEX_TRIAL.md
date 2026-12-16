# OpenQodex trial: local, report-only PR review next to `pr-review.yml`

Date: 16 December 2026. Issue: [#131](https://github.com/Zain0o/jathleteb/issues/131).
Tool: OpenQodex, pinned to npm `npx -y openqodex@0.30.0` (0.30.0; npm latest at trial time was 0.30.1, not used).
Reviewer: local Codex CLI 0.177.4, logged in with ChatGPT (subscription quota), effort medium.

## Method

Three merged jathleteb PRs of different kinds were checked out at their exact PR head in one scratch clone outside this repository's working tree. Each run compared the PR head with its base commit and wrote every OpenQodex file to a report directory outside the scratch clone. No `openqodex init` was run in the scratch clone or in the real repository, and no hooks or push gate were installed.

The Claude Code 2.1.332 login on this machine had reached its weekly limit (`You've hit your weekly limit · resets Dec 21 at 7am`), so the trial used the already-installed, already-logged-in Codex reviewer instead. No API key, paid provider or new spend was used.

### Command and scratch config

Each run used the same command, changing only the checked-out head, base SHA and report directory:

```sh
PATH="<codex-cli-bin-dir>:$PATH" \
CODEX_HOME="$HOME/.codex" HOME="$SCRATCH_HOME" \
OPENQODEX_TELEMETRY=0 DO_NOT_TRACK=1 \
npx -y openqodex@0.30.0 review \
  --base <PR base SHA> \
  --reviewer codex \
  --offline \
  --config "$SCRATCH/config.yaml" \
  --report-dir "$SCRATCH/reports/pr-<number>" \
  --timeout 600
```

`$SCRATCH/config.yaml` was:

```yaml
version: 1
openqodex_telemetry: 0
review:
  pr_comment: off
  reviewer_web: off
```

Report-only settings: `review.block_on_severity` was left unset (warnings only, exit 0). `--config` and `--report-dir` were both outside the repository, so OpenQodex wrote nothing under `.openqodex/` in the checkout. Its own receipt line confirmed `this review is not recorded for the push hooks`.

`npx -y openqodex@0.30.0 trust` (and `trust --list`) printed `No custom scanners in .openqodex/config.yaml.` and exited 0. There were no custom or pending scanners to approve; no `trust --yes` approval was issued. The bundled scanners are enabled by default and no third-party scanner was added.

### Nothing posted, telemetry off

- `review.pr_comment: off` and `openqodex_telemetry: 0` were set in the scratch config, with `OPENQODEX_TELEMETRY=0` and `DO_NOT_TRACK=1` in the environment.
- `--offline` was passed to every run. OpenQodex documents that offline mode fetches nothing and calls no `gh`; `pr_comment` was also off as a second layer.
- No GitHub token or secret was passed to OpenQodex.
- After the three runs, all three PRs still had zero review comments and their latest issue comments were unchanged from before the trial (PR #135: `github-actions[bot] 2026-12-15T23:16:44Z`; PR #164: `Zain0o 2026-12-16T17:01:31Z`; PR #171: `Zain0o 2026-12-16T17:54:56Z`). No check run or PR comment was created by the trial.
- Under the scratch `HOME`, no `~/.openqodex/telemetry/id` was created; telemetry was off. The scratch `HOME` and clone were deleted after the trial.

### Scanner limitation from `--offline`

OpenQodex reported `0 scanners ran` on every run. Semgrep was disabled offline (`the rule packs need the network`), and gitleaks/oxlint/actionlint/zizmor were `not installed (installs are off)` because `--offline` also disables scanner downloads. The trial therefore compares OpenQodex's **AI reviewer** findings with `pr-review.yml` results; OpenQodex's bundled scanner layer was not exercised. The existing `review-static` CI jobs did run gitleaks and Semgrep CE on all three heads and found no leaks and no Semgrep findings.

## PR 1 — UI: #135 "Load Vercel Analytics only on Vercel builds"

- URL: https://github.com/Zain0o/jathleteb/pull/135
- Head: `a2a93754f95154ec2b16e2ac478f910b2d1b9f1e` · Base: `013fc6aa6fa0246de8070c0193386b30e65ccad4`
- Changed: `src/main.tsx`, `src/vite-env.d.ts`, `vite.config.ts` (+12 −1)
- OpenQodex run: verdict `passed` (warnings only), 1 unit, 2 sessions, wall time 70 s, total_ms 69,147.

### OpenQodex findings

| #   | Severity | File:line         | Finding                                   | Classification                                      | Reason                                                                                                                                                                                                                                                                                                                                                                                    |
| --- | -------- | ----------------- | ----------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | minor    | `src/main.tsx:40` | Inaccurate analytics disclosure on Render | **Real** (minor documentation/privacy-notice drift) | The guard now disables Vercel Web Analytics when `VITE_ON_VERCEL` is false (Render builds), but `src/legal/content.ts:160` still says the homepage, terms, privacy and copyright pages "use Vercel Web Analytics" without qualifying it to Vercel deployments. The README makes the same unqualified claim. Render visitors see an over-disclosure of analytics that is not loaded there. |

### `pr-review.yml` findings

| Job                         | Result                                                                                                                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `review-static`             | Pass. gitleaks 8.30.1: 1 commit, 401 bytes, `no leaks found`. Semgrep CE 1.189.0: `0 finding(s) in changed files; 0 error-level on added lines (blocking)`. OSV-Scanner not applicable (no manifest changed). |
| `review-ai`                 | Pass as `status: unavailable` at `a2a9375`; `defects: []`, models `openrouter/z-ai/glm-5.3:free` (exit 429 twice) and `opencode/deepseek-v4.1-flash-free` (exit 1). No AI findings.                           |
| `review-selftest` / `build` | Both pass.                                                                                                                                                                                                    |

### Comparison and cost

| Metric                           | Result                                                                                                                                  |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Overlap (same finding in both)   | 0                                                                                                                                       |
| Unique to OpenQodex              | 1 (`src/main.tsx:40`)                                                                                                                   |
| Unique to `pr-review.yml`        | 0                                                                                                                                       |
| False positives                  | 0                                                                                                                                       |
| Unclear                          | 0                                                                                                                                       |
| Real bugs found by only one tool | 1 — OpenQodex only (privacy notice vs Render analytics)                                                                                 |
| Quota used                       | 217,709 input tokens (52,796 fresh, 164,913 cache reads), 1,742 output tokens; 2 sessions; `costUsd: null` (Codex does not report cost) |
| Wall time                        | 70 s                                                                                                                                    |

## PR 2 — server: #164 "fix: cache hashed assets and images on Render (#145)"

- URL: https://github.com/Zain0o/jathleteb/pull/164
- Head: `7eb663e10c24aee70c672932231cfad64cb13d42` · Base: `a0375543c0a559acdfaf540ca6041e002dbec23c`
- Changed: `server/app.mjs`, `server/static.test.mjs` (+149 −6)
- OpenQodex run: verdict `passed` (warnings only), 1 unit, 2 sessions, wall time 73 s, total_ms 72,532.

### OpenQodex findings

| #   | Severity | File:line                        | Finding                                              | Classification                                 | Reason                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --- | -------- | -------------------------------- | ---------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | minor    | `server/app.mjs:89-91`           | Immutable caching for unhashed asset names           | **Real** (minor edge case; low current impact) | `/-[\w-]{8}\.[a-z0-9]+$/` matches any eight-character suffix, not only a Vite hash. For example `/assets/theme-darkmode.css` would match (`-darkmode.css`) and get `public, max-age=31536000, immutable`, contradicting the comment that unhashed `/assets` names must not become immutable. The existing test only checks `site.css`, `logo.svg` and `app-v2.js`, and there is no `public/assets/` file today, so current impact is low, but the guard is weaker than stated. |
| 2   | minor    | `server/static.test.mjs:266-270` | Fixture cleanup skipped on application setup failure | **Real** (minor test hygiene)                  | The new test opens the test database and creates the temporary `dist/` before registering `t.after`. If `buildApp()` rejects, `t.after` is never registered, so the temp directory and database/schema are not cleaned up. The test already fails in that case, but cleanup is skipped exactly when debugging is needed.                                                                                                                                                       |

### `pr-review.yml` findings

| Job                         | Result                                                                                                                                                                                                      |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `review-static`             | Pass. gitleaks 8.30.1: 1 commit, 5.27 KB, `no leaks found`. Semgrep CE 1.189.0: `0 finding(s) in changed files; 0 error-level on added lines (blocking)`. OSV-Scanner not applicable (no manifest changed). |
| `review-ai`                 | Pass as `status: unavailable` at `7eb663e`; `defects: []`, models `openrouter/z-ai/glm-5.3:free` (exit 1 after 240 s, AbortError) and `opencode/deepseek-v4.1-flash-free` (exit 1). No AI findings.         |
| `review-selftest` / `build` | Both pass.                                                                                                                                                                                                  |

### Comparison and cost

| Metric                           | Result                                                                                                     |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Overlap (same finding in both)   | 0                                                                                                          |
| Unique to OpenQodex              | 2 (`server/app.mjs:89-91`, `server/static.test.mjs:266-270`)                                               |
| Unique to `pr-review.yml`        | 0                                                                                                          |
| False positives                  | 0                                                                                                          |
| Unclear                          | 0                                                                                                          |
| Real bugs found by only one tool | 2 — OpenQodex only (8-character suffix cache rule, test cleanup on setup failure)                          |
| Quota used                       | 221,828 input tokens (75,175 fresh, 146,653 cache reads), 2,448 output tokens; 2 sessions; `costUsd: null` |
| Wall time                        | 73 s                                                                                                       |

## PR 3 — CI/docs: #171 "CI: add zizmor workflow security audit for .github changes (#130)"

- URL: https://github.com/Zain0o/jathleteb/pull/171
- Head: `3195c3bf5d413c813919168f7c3a3d9b8c11b573` · Base: `bdfc66a609c3b67b084b663de4118c3280b12180`
- Changed: `.agents/WORKFLOW.md`, `.github/workflows/pr-review.yml`, `.github/workflows/quality.yml`, `.github/workflows/unapprove-on-push.yml`, `.github/workflows/zizmor.yml`, `.github/zizmor.yml`, `docs/LOCAL_CHECKS.md` (+116 −14)
- OpenQodex run: verdict `passed` (warnings only), 1 unit, 2 sessions, wall time 124 s, total_ms 122,349.

### OpenQodex findings

| #   | Severity | File:line                            | Finding                                                    | Classification                              | Reason                                                                                                                                                                                                                                                                                                                                                                                             |
| --- | -------- | ------------------------------------ | ---------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | major    | `.github/workflows/zizmor.yml:21-22` | Pending main audits can be cancelled                       | **Real**                                    | GitHub Actions keeps only one pending run per concurrency group and replaces an earlier pending run even when `cancel-in-progress` is false. All `main` pushes share `github.ref`, so a third rapid push can displace the pending audit of the second commit despite the comment that every `main` commit keeps a result. Using a per-run group (for example `github.run_id`) for pushes fixes it. |
| 2   | major    | `docs/LOCAL_CHECKS.md:62-64`         | Local installation continues after checksum failure        | **Real** (security documentation hardening) | The example lists `curl`, `shasum -c`, `tar` and execution as separate shell lines. Pasting the block into a shell, or running it without `set -e`, continues to extract and execute even if the checksum check fails. Chaining verification, extraction and execution with `&&` makes the checksum failure stop the example.                                                                      |
| 3   | minor    | `.github/zizmor.yml:22-23`           | Repository-wide secret exception exceeds its justification | **Real** (minor defense-in-depth)           | `rules.secrets-outside-env.config.allow` is a name-based allowlist that exempts `OPENROUTER_API_KEY` anywhere in the repository, while the reason describes only the AI review script. zizmor also supports scoped ignores (workflow filename and line), matching the file's own rule that ignore entries name the workflow and line.                                                              |
| 4   | minor    | `.github/zizmor.yml:18`              | Secret exception misstates the default provider order      | **Real** (minor documentation drift)        | The new comment calls `OPENROUTER_API_KEY` a fallback for when OpenCode is used up, but `DEFAULT_MODELS` in `scripts/review/ai-review.mjs:32-35` lists OpenRouter first and `usableModels` preserves that order. When the key exists, OpenRouter is tried first. The same wording already existed in `pr-review.yml`; the PR repeated it in the new baseline comment.                              |

### `pr-review.yml` findings

| Job                          | Result                                                                                                                                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `review-static`              | Pass. gitleaks 8.30.1: 2 commits, 7.37 KB, `no leaks found`. Semgrep CE 1.189.0: `0 finding(s) in changed files; 0 error-level on added lines (blocking)`. OSV-Scanner not applicable (no manifest changed). |
| `review-ai`                  | Pass as `status: unavailable` at `3195c3b`; `defects: []`, models `openrouter/z-ai/glm-5.3:free` (exit 1 after 240 s, AbortError) and `opencode/deepseek-v4.1-flash-free` (exit 1). No AI findings.          |
| `review-selftest` / `build`  | Both pass.                                                                                                                                                                                                   |
| `zizmor` (separate workflow) | Pass: `No findings to report (1 suppressed)` with the PR's baseline.                                                                                                                                         |

### Comparison and cost

| Metric                           | Result                                                                                                                                              |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overlap (same finding in both)   | 0                                                                                                                                                   |
| Unique to OpenQodex              | 4 (2 major, 2 minor)                                                                                                                                |
| Unique to `pr-review.yml`        | 0                                                                                                                                                   |
| False positives                  | 0                                                                                                                                                   |
| Unclear                          | 0                                                                                                                                                   |
| Real bugs found by only one tool | 4 — OpenQodex only (pending main run cancellation, checksum example continues on failure, repository-wide secret allowlist, provider-order comment) |
| Quota used                       | 295,101 input tokens (66,772 fresh, 228,329 cache reads), 4,772 output tokens; 2 sessions; `costUsd: null`                                          |
| Wall time                        | 124 s                                                                                                                                               |

## Cross-PR summary

| PR        | Kind    | OpenQodex findings | Real  | False positive | Unclear | `pr-review` static findings | `pr-review` AI findings | Overlap | Unique to OpenQodex | Unique to `pr-review` | Wall time |
| --------- | ------- | ------------------ | ----- | -------------- | ------- | --------------------------- | ----------------------- | ------- | ------------------- | --------------------- | --------- |
| #135      | UI      | 1 minor            | 1     | 0              | 0       | 0                           | 0 (`unavailable`)       | 0       | 1                   | 0                     | 70 s      |
| #164      | server  | 2 minor            | 2     | 0              | 0       | 0                           | 0 (`unavailable`)       | 0       | 2                   | 0                     | 73 s      |
| #171      | CI/docs | 2 major + 2 minor  | 4     | 0              | 0       | 0                           | 0 (`unavailable`)       | 0       | 4                   | 0                     | 124 s     |
| **Total** |         | **7**              | **7** | **0**          | **0**   | **0**                       | **0**                   | **0**   | **7**               | **0**                 | **267 s** |

### Quota cost

- Reviewer: local Codex CLI 0.177.4 on the existing ChatGPT login, effort medium; no API key, no paid plan or credits, no new spend.
- Tokens reported by OpenQodex `usage.json`: **734,638 input tokens** (194,743 fresh + 539,895 cache reads), **8,962 output tokens**, across 2 sessions per PR (finder + verifier) and 6 sessions total.
- Wall time: **267 s** (~4 min 27 s) for all three PRs; OpenQodex's own `total_ms` sum is 264.0 s. No `costUsd` was reported by Codex (`null` for every run); the lane Usage page was not read programmatically, so the token counts above are the cost record.
- Existing CI `pr-review.yml` cost was unchanged (free hosted models; all three review-ai runs were unavailable and spent nothing on OpenRouter/OpenCode).

### Limitations

- The existing `review-ai` was `status: unavailable` on all three heads because both free models failed on the hosted runs. The head-to-head AI comparison is therefore OpenQodex's findings against zero available AI findings, not a quality comparison between two working AI reviewers. OpenQodex's findings were verified against the code, not accepted on trust.
- `review-static` is a deterministic scanner layer and does not do semantic review, so zero findings there is expected for most of these issues. Its gitleaks and Semgrep results are still the static baseline for this trial.
- `--offline` skipped OpenQodex's networked scanners (semgrep, osv-scanner and others) and scanner downloads, so OpenQodex's scanner overlap with `review-static` was not measured. A separate online local run with scanners installed would be needed to compare scanner output.
- All seven findings are real, but several are low-impact doc, config-comment or test-hygiene issues. The highest-impact findings are on PR #171 (pending main audits can be cancelled; the local zizmor install example continues after a checksum failure).
- The sample is three small merged PRs, not a precision benchmark; 0 false positives in 7 findings is encouraging but small.

## Follow-up slice (not implemented in this PR)

If the team wants to use OpenQodex alongside `pr-review.yml`, start with a local-only, report-only step for engineering lanes:

1. Add a documented local command (for example a wrapper script or a `docs/LOCAL_CHECKS.md` section) that runs pinned `npx -y openqodex@<version> review --base origin/main --reviewer codex --offline --config <scratch config> --report-dir <outside repo>`, with `pr_comment: off`, `openqodex_telemetry: 0`, `review.reviewer_web: off`, no `block_on_severity` and no `init`/hooks. It should refuse to run if the config enables comments or telemetry, should never run on a hosted CI runner, and should keep reports outside the repository.
2. Fix the actionable findings from the merged PRs in follow-up changes: use a per-run concurrency group for `main` pushes in `.github/workflows/zizmor.yml`; chain checksum, extraction and execution in `docs/LOCAL_CHECKS.md`; scope the zizmor secret exception to the workflow/line instead of a repository-wide secret allowlist; correct the provider-order comment; tighten the hashed-asset pattern or use a build manifest in `server/app.mjs`; register cleanup earlier in the new `server/static.test.mjs` test; qualify the privacy notice/README analytics wording for Render.
3. Re-run this trial when `review-ai` has answered successfully on the same PRs, and optionally run one online local pass with gitleaks/Semgrep installed to compare the scanner layers. Re-evaluate whether a fix is needed on PR lanes only, never as a hosted-runner job.

## Acceptance criteria evidence

| Criterion                                                                     | Evidence                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Three PRs compared with the table described and openqodex version used        | PR #135, #164 and #171 sections above, with findings tables, `pr-review.yml` results, overlap/unique/false-positive classification, quota/wall time, and version `0.30.0` from `npx -y openqodex@0.30.0 --version`. |
| Nothing posted to GitHub; `pr_comment` and telemetry off (stated with config) | Scratch config and command in "Method"; `--offline`; post-run comment/review-comment counts unchanged (zero review comments on all three PRs; latest issue comments predate the trial).                             |
| No secret or key committed; no hosted-runner job added                        | Only `docs/OPENQODEX_TRIAL.md` is changed in this PR; no workflow files changed; the trial used the existing Codex login only; required `review-static` (gitleaks/Semgrep/OSV) runs as the PR secret scan.          |
| Quota cost recorded; doc ends with adopt, local-only or drop plus reason      | "Quota cost" above records 734,638 input / 8,962 output tokens and 267 s wall time; the final section is the verdict.                                                                                               |
| Real repo working tree has no `.openqodex/` leftovers                         | `find . -maxdepth 4 -name '.openqodex*'` in the real repository returns nothing; `git status --short` shows only this doc; the scratch clone, scratch HOME and reports were deleted at the end.                     |

## Verdict: local-only

**Local-only**: adopt OpenQodex as an optional, report-only local reviewer for engineering lanes, not as a hosted-runner CI job. Reason: in three pinned, offline, report-only runs it took 267 s and 734,638 input / 8,962 output subscription tokens (no new spend, no keys) and found 7 findings, all 7 verified real and 0 false positives, across server, UI and CI/docs changes; it found 7 real issues that the current `pr-review.yml` run did not surface (though its AI check was unavailable on all three heads and its static scanners are not semantic reviewers). It is not adopted into CI because a hosted runner would need either a paid `ANTHROPIC_API_KEY` or an exposed personal login, both explicitly out of scope; its bundled scanner comparison also remains unmeasured offline. Keep the existing `pr-review.yml` as the merge gate and use OpenQodex only as a local pre-push/advisory report step after the follow-up slice above is reviewed.
