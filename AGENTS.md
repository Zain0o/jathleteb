# Repository workflow

- `main` is the default branch and target for all new PRs. PR #20 promoted `feature-course-branch` to `main` on 11 December 2026. Preserve `V1-WEBSITE` as a historical snapshot.
- Use a task, feature or agent branch such as `el/<task>` for Engineering Lead PRs or `codex/<task>` for local work. Never push directly to `main` or `codex/*`. Publish local work to a permitted task branch and open the PR against `main`.
- For every completed change, run local checks, commit the changes and obtain an independent review of that exact commit against the current `main` base. The user authorizes automatic push, PR creation, checks and merge into `main` after review passes; do not leave a passing PR open unnecessarily.
- Use `npm run pr:ship -- --title "..." --body-file /tmp/pr.md --review-file /tmp/review.json`. The review file records the actual independent reviewer, exact head SHA, base SHA, verdict, summary and unresolved blockers. This command pushes, opens/reuses the PR, records the local review, runs exact-commit local Dagger and GitHub checks, and merges only when gates pass. Never invent review evidence, approve your own PR as another reviewer, or bypass required GitHub reviews/protections.
- Confirm that `pr:ship` targets `main` before running it. `npm run pr:verify` remains available for verification without merging. Confirm the actual merged state and check the resulting deployment of `main`. Promotion to production requires a user instruction covering that release.
- Keep Dagger on the laptop: use the provided wrapper and pinned local Docker engine. Do not enable Dagger Cloud, Cloud checks, remote engines or Cloud tracing. Do not add a GitHub Actions Dagger runner. Existing Website checks continue in GitHub Actions independently.
- The status publisher requires a clean, committed, pushed checkout and an open PR. If files or HEAD change while checking, commit/push and verify again. A local status is a laptop attestation, not a GitHub-hosted Dagger run.
- Keep `.env*`, `.vercel`, `.platform-data`, credentials, dependencies and the `accumulated/` archive out of check containers. Preserve the module's source allowlist when extending checks.
- Use the configured GitHub-linked author identity. Do not fabricate commits, test results, reviews, contributions or approvals.

## Safety rules

- Keep all existing security and privacy rules in force. Never contact Josh Ballard.
- Never enable live payments or change production Supabase, Render or DNS settings without Zain's explicit approval.
- Required quality gates include the test suite, `npm run check:guide-bundle` and the Postgres concurrency tests (`npm run test:postgres`).

See [local checks](docs/LOCAL_CHECKS.md) for setup, coverage and commands.
