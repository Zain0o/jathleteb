# jathleteb engineering workflow (source of truth)

Last updated: 2026-12-16

> Follows the global kit convention for .agents/WORKFLOW.md. Project facts live in AGENTS.md. This file describes how jathleteb actually runs; keep it true.

## Changelog

- 2026-12-16: Q-NO-SWITCH-OFF guard adopted (jathleteb #180): Website checks runs `scripts/check-no-switch-offs.mjs` in the `no-switch-offs` job on pull requests so new skips, lint/type suppressions, retries, coverage ignores and weakened CI configs fail. Reviewed exceptions live in `.agents/switch-offs-allowed.txt` with reasons; the six inline hook suppressions in programme preview were removed by fixing hook dependencies and refs.
- 2026-12-16: workflow security audit (jathleteb #130): `.github/workflows/zizmor.yml` runs pinned, SHA-256-checked zizmor 1.33.1 on pull requests and pushes to `main` that touch `.github/**`, with a read-only token and `.github/zizmor.yml` baseline that may only shrink. It is path-filtered, so it is not a required check; see `docs/LOCAL_CHECKS.md` for the local command.
- 2026-12-15: Dependabot grouping: 0.x dependencies, runtime and dev (`@electric-sql/pglite`, `sharp`), are listed in `exclude-patterns` of the `compatible-updates` group in `.github/dependabot.yml`, because 0.x minors are breaking under semver. They get their own PRs, so a 0.x bump that needs review cannot hold back patch and minor updates, including security fixes (jathleteb #126).
- 2026-12-15: unapprove-on-push gets pull-requests: write and fails loudly when the label removal fails (the Dependabot rebase on #127 hit a 403 that || true hid). Added this file with the merge queue section. The queue (.mergify.yml, #116) now accepts el/* branches or Dependabot PRs, and only once the lead has applied el-approved after the gate.

## How this doc stays current

- The Engineering Lead updates this file in the same PR whenever the process, roles, tools or routines change, and bumps "Last updated" plus a Changelog line.

## Diagram

Actors: **EL** = Engineering Lead. **Build thread** = T3 worktree thread. **CI** = GitHub Actions. **Mergify** = the merge queue app.

```mermaid
flowchart TD
    A["Build on el/slug, or Dependabot opens a PR<br/>Actor: Build thread or Dependabot"] --> L["Open PR to main"]
    L --> C{"Required checks green on the PR head?"}
    C -->|No| F["Fix on the same branch or merge main in"] --> C
    C -->|Yes| G["MERGE GATE<br/>Actor: EL"]
    G --> V{"Verdict"}
    V -->|NEEDS WORK| R["Defect list to the branch owner"] --> F
    V -->|PASS| Q["Apply el-approved at the gated head SHA<br/>Actor: EL"]
    Q --> MQ{"Queue conditions: base main, el/* or dependabot bot, el-approved, not draft, no conflict"}
    MQ -->|No| W["Stays open until the conditions hold"]
    MQ -->|Yes| B["Batch of up to 4 PRs on current main in a draft PR<br/>Actor: Mergify"]
    B --> T{"build and review-static green on the batch?"}
    T -->|No| W
    T -->|Yes| S["Squash-merge, delete branch<br/>Actor: Mergify"]
    S --> P["Post-merge CI and deploy check"]
    U["Any push to an approved PR removes el-approved<br/>.github/workflows/unapprove-on-push.yml"] -.-> G
```

## Where it lives

| Step           | Actor                      | Where it lives                                                 | Output                                                |
| -------------- | -------------------------- | -------------------------------------------------------------- | ----------------------------------------------------- |
| Build          | Build thread or Dependabot | The repo                                                       | Commits on a PR branch                                |
| CI             | CI                         | .github/workflows/quality.yml, .github/workflows/pr-review.yml | build, no-switch-offs, review-static, review-selftest |
| Workflow audit | CI                         | .github/workflows/zizmor.yml                                   | zizmor on `.github/**` changes                        |
| Merge gate     | EL                         | This file, "Merge queue" below                                 | Verdict bound to the head SHA                         |
| Queue entry    | EL                         | .mergify.yml                                                   | el-approved label at the gated head SHA               |
| Label reset    | CI                         | .github/workflows/unapprove-on-push.yml                        | el-approved removed on every push                     |
| Merge          | Mergify                    | .mergify.yml                                                   | Squash merge on main                                  |

## Merge queue

Mergify runs the merge queue (.mergify.yml). Nobody merges by hand.

| Rule                | Detail                                                                                                                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Who can enter       | Base is main, and the head branch is el/* or the PR is a Dependabot PR (author = dependabot bot)                                                                                                 |
| Gate first          | The PR also needs el-approved, must not be a draft and must have no conflict                                                                                                                     |
| Who labels          | EL adds el-approved only after the merge gate passes at the current head SHA: required CI checks green on the PR head with real test counts, plus the other gate checks that apply to the change |
| Dependabot PRs      | Dependabot PRs queue once they carry el-approved, which the lead adds after the gate, same as el/* PRs. Green CI alone is not enough                                                             |
| Pushes              | Every push removes el-approved, so a Dependabot rebase or a new commit needs a fresh gate and a fresh label                                                                                      |
| Removal failure     | unapprove-on-push has issues: write and pull-requests: write, and a failed removal turns the job red (no silent success)                                                                         |
| Fork PRs            | Fork PRs get a read-only token, so unapprove cannot remove the label and the job goes red. In that case the lead removes el-approved by hand. Never use pull_request_target for this             |
| What the queue does | Mergify builds a batch of up to 4 queued PRs on top of current main in a draft PR. CI (build, review-static) re-tests that exact result, and only then does the Mergify app squash-merge each PR |

## After merge: QA Gate and deploys

For PRs that change no runtime code (CI, config, docs or dependabot.yml only), QA Gate may PASS on the first production deploy of a descendant SHA that contains the merge commit, if that deploy itself passed QA. Runtime PRs still need their exact SHA, or a descendant deploy plus a full QA run.
