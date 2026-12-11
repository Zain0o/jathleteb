# Repository workflow

- Use a task branch, normally `codex/<task>`. Course-platform work currently targets `feature-course-branch`; preserve `main` and the `V1-WEBSITE` snapshot unless the user authorizes a promotion.
- For every completed change, run local checks, commit the changes and obtain an independent review of that exact commit against the current course-branch base. The user authorizes automatic push, PR creation, checks and merge into `feature-course-branch` after review passes; do not leave a passing PR open unnecessarily.
- Use `npm run pr:ship -- --title "..." --body-file /tmp/pr.md --review-file /tmp/review.json`. The review file records the actual independent reviewer, exact head SHA, base SHA, verdict, summary and unresolved blockers. This command pushes, opens/reuses the PR, records the local review, runs exact-commit local Dagger and GitHub checks, and merges only when gates pass. Never invent review evidence, approve your own PR as another reviewer, or bypass required GitHub reviews/protections.
- `npm run pr:verify` remains available for verification without merging. Confirm the actual merged state and check the resulting course-branch deployment. Preserve `main` and `V1-WEBSITE`; promotion to production requires a user instruction covering that release.
- Keep Dagger on the laptop: use the provided wrapper and pinned local Docker engine. Do not enable Dagger Cloud, Cloud checks, remote engines or Cloud tracing. Do not add a GitHub Actions Dagger runner. Existing Website checks continue in GitHub Actions independently.
- The status publisher requires a clean, committed, pushed checkout and an open PR. If files or HEAD change while checking, commit/push and verify again. A local status is a laptop attestation, not a GitHub-hosted Dagger run.
- Keep `.env*`, `.vercel`, `.platform-data`, credentials, dependencies and the `accumulated/` archive out of check containers. Preserve the module's source allowlist when extending checks.
- Use the configured GitHub-linked author identity. Do not fabricate commits, test results, reviews, contributions or approvals.

See [local checks](docs/LOCAL_CHECKS.md) for setup, coverage and commands.
