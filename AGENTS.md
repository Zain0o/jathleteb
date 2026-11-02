# Repository workflow

- Use a task branch, normally `codex/<task>`. Course-platform work currently targets `feature-course-branch`; preserve `main` and the `V1-WEBSITE` snapshot unless the user authorizes a promotion.
- For every completed change, run `npm run check:dagger` locally, commit the reviewed changes, push the branch and create or update a pull request. Do not silently merge the PR.
- After pushing, run `npm run pr:verify`. It reruns local Dagger checks, reports `dagger/local` on the exact pushed commit and waits for GitHub checks. Confirm the PR link and actual results to the user. Never describe pending or failed checks as passed.
- Keep Dagger on the laptop: use the provided wrapper and pinned local Docker engine. Do not enable Dagger Cloud, Cloud checks, remote engines or Cloud tracing. Do not add a GitHub Actions Dagger runner. Existing Website checks continue in GitHub Actions independently.
- The status publisher requires a clean, committed, pushed checkout and an open PR. If files or HEAD change while checking, commit/push and verify again. A local status is a laptop attestation, not a GitHub-hosted Dagger run.
- Keep `.env*`, `.vercel`, `.platform-data`, credentials, dependencies and the `accumulated/` archive out of check containers. Preserve the module's source allowlist when extending checks.
- Use the configured GitHub-linked author identity. Do not fabricate commits, test results, reviews, contributions or approvals.

See [local checks](docs/LOCAL_CHECKS.md) for setup, coverage and commands.
