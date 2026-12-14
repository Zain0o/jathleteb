# PR review stack (global kit)

Free and layered. Every pull request runs `.github/workflows/pr-review.yml`:

| Check             | Tool                                                                                                                                                                                                                                   | Blocks?                | Notes                                                                                                                                                                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `review-static`   | gitleaks (secrets in the PR's commits), Semgrep CE (changed files), OSV-Scanner (when manifests change)                                                                                                                                | Yes                    | Fails only on new problems: a secret in this PR, an error-level SAST finding on an added line, a new high or critical dependency vulnerability. Semgrep findings are also posted inline by reviewdog.                                           |
| `review-ai`       | Free, zero-retention models: OpenCode free tier (DeepSeek V4.1 Flash, Hy4 Flash, MiMo V2.6 Flash; no key) then OpenRouter `z-ai/glm-5.3:free` on zero-data-retention endpoints (repository secret `OPENROUTER_API_KEY`, free, no card) | Verified blockers only | Rules: `.github/review/review-rules.md`. A blocker must quote a changed line and be a rule, security, secrets, tests, payments or data-loss issue. One request per review, no tools. Skipped on drafts, bot PRs and the `skip-ai-review` label. |
| `review-selftest` | node --test on the PR's own review scripts                                                                                                                                                                                             | No (advisory)          | Read-only token; the blocking jobs always run the base branch's scripts.                                                                                                                                                                        |
| `review-lint`     | reviewdog with ESLint and tsc                                                                                                                                                                                                          | Never                  | Inline comments on added lines. On when the repository variable `REVIEW_LINT_INLINE` is `true`.                                                                                                                                                 |

Policy (the rules and the review scripts) is read from the base branch when it exists there, so a pull request cannot loosen the rules it is reviewed against.

## Merge gate interface

- Required checks: `review-static` and `review-ai` (a skipped run counts as passed, which is what GitHub does).
- `review-ai` red: read the sticky comment marked `<!-- pr-review:ai -->`. Its JSON block has `schema: pr-review/v1`, `head`, `status` (`reviewed` or `unavailable`) and `defects` in the t3-repair shape (`id`, `check`, `file`, `line`, `claim`, `action`, `evidence`, plus `severity`, `category`, `verified`, `fingerprint`). The same data is the `review-ai` artifact (`review-ai.json`).
- Waiver: the label `ai-review-waived`, applied after the head commit, overrides a red `review-ai` for that head only. Engineering Lead applies it after reading the finding.
- `status: unavailable` (the free models did not answer, or the 10-minute review budget ran out): `review-ai` passes; treat it as no AI review and rely on the design approval.
- Repair loop: send blockers and majors to the PR's T3 thread as defects; minors are optional. The same fingerprint twice with no new evidence follows the repeat-defect rule.

## Tuning

- Rules: edit `.github/review/project-review.md` or the project overlay, then `node scripts/review/compose-rules.mjs --write`.
- Models: repository variable `AI_REVIEW_MODELS` (comma list). Send project code only to zero-retention models.
- Semgrep rulesets: repository variable `SEMGREP_CONFIGS` (space separated, default `p/default`).
- Tests: `node --test scripts/review/review-selftest.mjs`.
