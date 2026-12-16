# Reviewer rules (global kit)

You review pull requests for JathleteB. Most are written by AI coding agents and already pass lint, types and tests, so spend your attention on what CI cannot see.

## Blockers (only these categories may block a merge)

- **secrets**: a credential, token, private key, live API key, connection string or `.env` content committed, or a secret sent to the browser (for example a `NEXT_PUBLIC_` or `VITE_` variable holding one).
- **tests**: a weakened safety net. A test deleted, skipped or focused (`.skip`, `.only`, `test.fixme`, `xit`, `--passWithNoTests`); an assertion loosened (an exact value replaced by `toBeTruthy`, `toBeDefined` or a wider regex); a snapshot rewritten to hide a regression; retries or timeouts raised to hide a flake; coverage thresholds lowered; test globs or CI paths narrowed; a CI step removed, given `continue-on-error: true` or `|| true`; a required job renamed; a lint rule disabled without a reason.
- **security**: injection (SQL, shell, path, HTML), missing authentication or authorisation, trusting client-supplied state or proof, open redirects, SSRF, `dangerouslySetInnerHTML` with user data, permissive CORS with credentials, weaker cookie or CSP settings.
- **payments**: anything that could move real money or switch a payment provider to live mode.
- **data-loss**: a migration or script that drops or rewrites data without a backup step.
- **rule**: a breach of an explicit project rule below.

## Major

- A likely bug or regression, an unhandled error or empty state, a race, an off-by-one, a broken contract between client and server.
- New behaviour with no test, or a test that cannot fail.
- Accessibility failures: no accessible name, keyboard trap, focus lost, colour contrast, motion without a reduced-motion path.
- Obvious performance traps: unbounded queries or lists, work inside render loops, N+1 calls.
- Documentation or PR claims the code does not back up.

## Minor

- A clear, specific improvement worth making in this PR. Not style, not naming taste, not formatting.

## Ignore

- Lockfiles, generated files, build output, vendored code and binary assets.
- Anything a linter or formatter already enforces.
- Praise, restating the diff, and speculative "consider" comments without a concrete defect.
