# jathleteb engineering workflow (source of truth)

Last updated: 2026-12-16

> Follows the global kit convention for .agents/WORKFLOW.md. Project facts live in AGENTS.md. This file describes how jathleteb actually runs; keep it true.

## Changelog

- 2026-12-16: Vendored the silent-by-default gate from lead-kit (#110, #112, #113, #114, #115, #116, #117) in shadow mode: guards (`guard/banned-words`, `guard/workflow-doc`, `guard/public-workflows`, actionlint, zizmor), `gate/ready` aggregator, status ledger + speed metrics on the orphan `ledger` branch, and the advisory `route/tools` router. Public workflows now pin literal GitHub-hosted runners (no `vars.CI_RUNNER` fallback), and `.mergify.yml` requires `status-success=gate/ready` alongside `build` and `review-static`. Shadow mode posts statuses but never touches labels; `unapprove-on-push.yml` stays until the enforce flip (lead-kit #121), then Gate removes `el-approved` on head moves (including Dependabot PRs) and that file is deleted (lesson lead-kit #67). jathleteb #154.
- 2026-12-15: Dependabot grouping: 0.x dependencies, runtime and dev (`@electric-sql/pglite`, `sharp`), are listed in `exclude-patterns` of the `compatible-updates` group in `.github/dependabot.yml`, because 0.x minors are breaking under semver. They get their own PRs, so a 0.x bump that needs review cannot hold back patch and minor updates, including security fixes (jathleteb #126).
- 2026-12-15: unapprove-on-push gets pull-requests: write and fails loudly when the label removal fails (the Dependabot rebase on #127 hit a 403 that || true hid). Added this file with the merge queue section. The queue (.mergify.yml, #116) now accepts el/* branches or Dependabot PRs, and only once the lead has applied el-approved after the gate.

## How this doc stays current

- The Engineering Lead updates this file in the same PR whenever the process, roles, tools or routines change, and bumps "Last updated" plus a Changelog line.

## Diagram

Actors: **EL** = Engineering Lead. **Build thread** = T3 worktree thread. **CI** = GitHub Actions. **Mergify** = the merge queue app. **Gate** = `.github/workflows/gate.yml` (shadow mode until the flip).

```mermaid
flowchart TD
    A["Build on el/slug, or Dependabot opens a PR<br/>Actor: Build thread or Dependabot"] --> L["Open PR to main"]
    L --> C{"Required checks green on the PR head?"}
    C -->|No| F["Fix on the same branch or merge main in"] --> C
    C -->|Yes| G["MERGE GATE<br/>Actor: EL"]
    G --> V{"Verdict"}
    V -->|NEEDS WORK| R["Defect list to the branch owner"] --> F
    V -->|PASS| Q["Apply el-approved at the gated head SHA<br/>Actor: EL"]
    Q --> RQ{"gate/ready and el-approved at the same head?"}
    RQ -->|No| W["Stays open until the conditions hold"]
    RQ -->|Yes| MQ{"Queue conditions: base main, el/* or dependabot bot, el-approved, status-success gate/ready, not draft, no conflict"}
    MQ -->|No| W
    MQ -->|Yes| B["Batch of up to 4 PRs on current main in a draft PR<br/>Actor: Mergify"]
    B --> T{"build, review-static and gate/ready green on the batch?"}
    T -->|No| W
    T -->|Yes| S["Squash-merge, delete branch<br/>Actor: Mergify"]
    S --> P["Post-merge CI and deploy check"]
    GT["Gate posts gate/ready from base-branch code only<br/>.github/workflows/gate.yml"] -.-> G
    U["Shadow: any push to an approved PR removes el-approved<br/>.github/workflows/unapprove-on-push.yml"] -.-> G
    F2["After the flip: Gate removes el-approved on head moves<br/>and unapprove-on-push.yml is deleted"] -.-> U
```

## Where it lives

| Step          | Actor                      | Where it lives                                                                                                                            | Output                                                                             |
| ------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Build         | Build thread or Dependabot | The repo                                                                                                                                  | Commits on a PR branch                                                             |
| CI            | CI                         | `.github/workflows/quality.yml`, `.github/workflows/pr-review.yml`                                                                        | build, review-static, review-selftest                                              |
| Guards        | CI                         | `.github/workflows/guards.yml`, `scripts/check-banned-words.mjs`, `scripts/check-workflow-doc.mjs`, `scripts/check-public-workflows.mjs`  | guard/banned-words, guard/workflow-doc, guard/public-workflows, actionlint, zizmor |
| gate.json     | Repo config                | `.agents/gate.json`, `.agents/gate.schema.json`                                                                                           | PR types, required checks, banned words                                            |
| Gate signal   | CI                         | `.github/workflows/gate-pr.yml`                                                                                                           | Read-only PR metadata + changed files artifact                                     |
| Gate          | CI trusted job             | `.github/workflows/gate.yml`, `tools/gate/aggregate.mjs`, `tools/gate/run.mjs`                                                            | gate/ready status (shadow: no label changes)                                       |
| Ledger signal | CI                         | `.github/workflows/ledger-pr.yml`                                                                                                         | Read-only PR event artifact                                                        |
| Status ledger | CI trusted job             | `.github/workflows/ledger.yml`, `tools/status-ledger/writer.mjs`, `tools/status-ledger/lib.mjs`                                           | status/ledger.json, events.jsonl on `ledger`                                       |
| Speed metrics | CI trusted job             | `tools/speed-metrics/collect.mjs`, `tools/speed-metrics/report.mjs`                                                                       | status/metrics.jsonl, status/speed.json                                            |
| Tool Router   | CI                         | `.github/workflows/tool-router.yml`, `.github/workflows/tool-router-pr.yml`, `tools/tool-router/router.mjs`, `.agents/tools-routing.json` | Tools block on issues, advisory route/tools check                                  |
| Merge gate    | EL                         | This file, "Merge queue" below                                                                                                            | Verdict bound to the head SHA                                                      |
| Queue entry   | EL                         | `.mergify.yml`                                                                                                                            | el-approved label at the gated head SHA                                            |
| Label reset   | CI                         | `.github/workflows/unapprove-on-push.yml`                                                                                                 | el-approved removed on every push (shadow only)                                    |
| Merge         | Mergify                    | `.mergify.yml`                                                                                                                            | Squash merge on main                                                               |

## Silent-by-default gate (shadow first)

- `.agents/gate.json` classifies PRs from changed paths into `ui`, `code`, `ci`, `deps` and `docs`, with the union of required checks, and maps the contract `CI` check to the repo job `build`.
- Split pattern only: `pr-review.yml`, `quality.yml`, `unapprove-on-push.yml` and every new workflow run on literal GitHub-hosted runners (`ubuntu-latest` / `ubuntu-slim`). No `pull_request_target`, no private reusable workflow, no self-hosted runner. Read-only `pull_request` recorders upload artifacts; trusted `workflow_run` jobs with minimal write permissions read only that artifact and base-branch code, and never check out PR code.
- `gate/ready` posts `success`, `pending` or `failure` on the current head SHA only, and posts `HOLD: awaiting reviewer` on `review/tests`, `review/design` and `review/deps` when the PR type needs them. `GATE_MODE` defaults to `shadow`: labels are never touched. Setting `GATE_MODE=enforce` (flip, lead-kit #121) adds `el-approved` on PASS and removes it on head moves; delete `unapprove-on-push.yml` in that flip.
- The status ledger lives on the orphan `ledger` branch (never merged) and records main CI/deploy/QA, every open PR and each required check's state and SHA. In shadow mode it records `agrees_with_manual` when the lead applies `el-approved` by hand.
- Speed metrics read the event stream, append `status/metrics.jsonl`, roll up last-50 p50/p90 in `status/speed.json`, and open or refresh one deduped `[speed]` issue only when a threshold in `.agents/gate.json` is crossed. No schedule trigger.
- The Tool Router is deterministic and advisory: on `agent-ready` issues it refreshes the `## Tools` block between markers, and on PRs it creates a neutral `route/tools` check from the recorder artifact. It uses no model and no secret.

## Merge queue

Mergify runs the merge queue (.mergify.yml). Nobody merges by hand.

| Rule                | Detail                                                                                                                                                                                                          |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who can enter       | Base is main, and the head branch is el/* or the PR is a Dependabot PR (author = dependabot bot)                                                                                                                |
| Gate first          | The PR also needs el-approved, must not be a draft and must have no conflict, and must have `status-success=gate/ready` on the head SHA                                                                         |
| Who labels          | EL adds el-approved only after the merge gate passes at the current head SHA: required CI checks green on the PR head with real test counts, plus the other gate checks that apply to the change                |
| Dependabot PRs      | Dependabot PRs queue once they carry el-approved, which the lead adds after the gate, same as el/* PRs. Green CI alone is not enough                                                                            |
| Pushes              | Every push removes el-approved (unapprove-on-push during shadow; Gate in enforce), so a Dependabot rebase or a new commit needs a fresh gate and a fresh label                                                  |
| Removal failure     | unapprove-on-push has issues: write and pull-requests: write, and a failed removal turns the job red (no silent success)                                                                                        |
| Fork PRs            | Fork PRs get a read-only token, so unapprove cannot remove the label and the job goes red. In that case the lead removes el-approved by hand. Never use pull_request_target for this                            |
| What the queue does | Mergify builds a batch of up to 4 queued PRs on top of current main in a draft PR. CI (build, review-static and gate/ready) re-tests that exact result, and only then does the Mergify app squash-merge each PR |

## After merge: QA Gate and deploys

For PRs that change no runtime code (CI, config, docs or dependabot.yml only), QA Gate may PASS on the first production deploy of a descendant SHA that contains the merge commit, if that deploy itself passed QA. Runtime PRs still need their exact SHA, or a descendant deploy plus a full QA run.
