# Coach authenticator security

Production coach accounts must complete a second factor before any training, media or coach-studio API access. Password reset and email verification continue to work during setup. Students keep their existing sign-in flow.

## Josh's setup

1. Use the existing password-reset link or sign in at `/learn/login`. If the coach email is unverified, the security screen sends a verification link automatically and continues after it is opened on any device. It offers a resend if delivery fails; it only claims success after the send is accepted.
2. Confirm the password on the coach-security screen.
3. Scan the QR code, open an authenticator on the same device, or reveal and copy the private setup key. The QR code is drawn locally; no external QR service receives the key. The screen lists compatible apps, including Apple Passwords, Google Authenticator, Microsoft Authenticator, 1Password and Authy.
4. Enter the app's six-digit code; the last digit submits it automatically. Save all ten backup codes somewhere private, separate from the device, and acknowledge that they have been saved.
5. Open the coach studio. Future sign-ins need the password and a fresh app code or unused backup code.

Setup and incomplete security challenges expire after ten minutes. If expired, sign in again; an existing pre-MFA session also needs a fresh sign-in. Enrolment signs out other sessions. Completed MFA sessions keep the existing seven-day maximum lifetime and rotate both the session cookie and CSRF value. The server checks the factor on every authenticated API request, including coach media and course-reading paths; hiding the studio link is not the protection.

Session rotation preserves a private browser-session family. Sign-out revokes that family under the same account lock used by MFA, so a concurrent factor completion cannot leave a replacement cookie usable after sign-out. Independently signed-in browsers keep their sessions. Migration `0009-session-families` adds a nullable field for rolling deployment; pre-existing sessions use their token hash as their initial family without changing the browser cookie.

At `/learn/security`, an authenticated coach can replace backup codes after entering the current password and a fresh factor. Replacement invalidates the previous backup-code set. Each backup code has 128 random bits, is stored only as an account-bound SHA-256 hash, and can be consumed once under an account-row lock. TOTP accepts the current 30-second step and at most one adjacent step; a persisted counter prevents reusing an accepted step. Six failed security attempts trigger a 15-minute account-wide lockout, in addition to request limits. Restarting the host does not reset the database lockout.

## Deployment and key custody

Production startup requires `COACH_MFA_KEY`, a cryptographically random 32-byte value encoded as base64. Generate a different key for each environment and provide it only to that API host. Never put it in Git, a `VITE_` variable, a browser, a PR body or a log. The deployment operator must retain a private recovery copy separately from database archives and from the database-backup encryption key.

Authenticator secrets are encrypted with AES-256-GCM, random nonces and account-bound authenticated data. Migration `0008-coach-mfa` adds the factor state and session flags without changing passwords or consuming verification/reset links. New secrets are shown only during authenticated, password-confirmed setup. Pending setup is bound to that session and expires after ten minutes. Enrolment and challenge completion rotate the session token. Password reset revokes sessions and leaves enrolled MFA and unused backup codes intact.

Do not replace or lose an environment's key without an authenticated re-encryption/recovery plan: a new key cannot decrypt existing factors. An off-site database backup is insufficient without the separately retained MFA key. Test recovery in an isolated restore, without opening a restored copy to customers or trusting its old sessions.

## Lost-factor recovery and remaining boundaries

Use an unused backup code first. If both the authenticator and all backup codes are lost, there is intentionally no email-only or password-only MFA reset endpoint. The owner must independently verify the coach's identity through an established channel before an audited operator-assisted reset; then revoke all sessions and pending setup and arrange fresh enrolment. No such reset or owner identity check was performed by this change. Never send passwords, setup keys or backup codes to support.

Application MFA does not configure Render, Supabase, Stripe, Resend, GitHub or email-account MFA. Their owners still need to enrol and retain recovery access separately. It also does not install external uptime, 5xx or delivery alerts. The approved-inbox routing gap and other launch requirements remain in [production operations](PRODUCTION_OPERATIONS.md).

## Verification

`npm run test:platform` includes the MFA suite: server-side access gates, email/CSRF/session checks, encrypted-secret tampering and account binding, expiry, TOTP replay, concurrent backup-code consumption, persisted lockout, password-reset preservation and backup-code replacement. The same fixtures run with PGlite locally and disposable native PostgreSQL in GitHub CI. Tests use synthetic accounts and never connect to the hosted database.

`npm run test:session-ui` checks automatic verification sends, deduplication across reloads and when browser storage is unavailable, truthful pending/failure states, retry, and refreshing the server-verified session. It uses synthetic accounts and mocked API responses.

The local browser rehearsal used a disposable in-memory API, installed sandboxed Chrome and WebKit, desktop and phone viewports, verification in a second tab with automatic continuation, QR decoding against the exact setup URI, real setup/confirmation, acknowledgement of backup codes, sign-out and password-plus-backup-code sign-in. This is local browser evidence, not proof that Josh has enrolled or tested his hosted account or that a particular device has opened its authenticator app.

Design references: [OTPAuth implementation and replay guidance](https://github.com/hectorm/otpauth), [OWASP MFA lifecycle and recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html).
