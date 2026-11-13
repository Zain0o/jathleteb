import { useState } from "react";
import { api } from "./api";
import type { User } from "./types";
import { BrandMark } from "../components/BrandMark";
import "./coach-security.css";

export type MfaSession = {
  user: User;
  csrf?: string;
  recoveryCodes?: string[];
};

export function CoachSecurity({
  user,
  recoveryCodes,
  onSession,
  onCodesSaved,
  onExit,
  onResend,
}: {
  user: User;
  recoveryCodes: string[];
  onSession: (session: MfaSession) => void;
  onCodesSaved: () => void;
  onExit: () => void;
  onResend: () => Promise<void>;
}) {
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(
    null,
  );
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await fn();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const enabled = user.mfa?.enabled;
  const verified = user.mfa?.verified;
  return (
    <main className="academy auth-page">
      <section className="academy-auth coach-security">
        <a href="/" className="academy-brand" aria-label="Jathleteb home">
          <BrandMark symbol={false} />
        </a>
        <h1>
          {recoveryCodes.length
            ? "KEEP YOUR BACKUP CODES."
            : !user.verified
              ? "VERIFY YOUR EMAIL FIRST."
              : verified
                ? "COACH SECURITY."
                : enabled
                  ? "ONE MORE CHECK."
                  : "PROTECT YOUR COACH ACCOUNT."}
        </h1>
        {error && (
          <p className="academy-error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="academy-success" role="status">
            {message}
          </p>
        )}
        {recoveryCodes.length ? (
          <>
            <p>
              Save these somewhere private, away from this device. Each code
              works once if you lose access to your authenticator. They are only
              shown now.
            </p>
            <ul className="coach-recovery-codes">
              {recoveryCodes.map((value) => (
                <li key={value}>
                  <code>{value}</code>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="academy-secondary"
              onClick={() =>
                void run(async () => {
                  await navigator.clipboard.writeText(recoveryCodes.join("\n"));
                  setCopied(true);
                })
              }
            >
              {copied ? "Codes copied" : "Copy backup codes"}
            </button>
            <label className="coach-security-confirm">
              <input
                type="checkbox"
                checked={saved}
                onChange={(e) => setSaved(e.target.checked)}
              />
              I have saved my backup codes somewhere private.
            </label>
            <button
              type="button"
              className="academy-button"
              disabled={!saved}
              onClick={onCodesSaved}
            >
              Continue to coach studio
            </button>
          </>
        ) : !user.verified ? (
          <>
            <p>
              Open the verification email sent to {user.email}. This confirms
              the address you will use for your coach account.
            </p>
            <button
              type="button"
              className="academy-button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await onResend();
                  setMessage("Check your email for the verification link.");
                })
              }
            >
              Send verification email
            </button>
            <p>
              After verifying, return here and refresh your verification status.
              If the security check has expired, sign in again.
            </p>
            <button
              type="button"
              className="academy-secondary"
              onClick={() => location.reload()}
            >
              Refresh verification status
            </button>
          </>
        ) : !enabled && !setup ? (
          <>
            <p>
              Add JATHLETEB to an authenticator app. You will enter its
              six-digit code each time you sign in, before opening your coach
              studio.
            </p>
            <form
              className="academy-form"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  const result = await api<{ secret: string; uri: string }>(
                    "/auth/mfa/setup",
                    "POST",
                    { password },
                  );
                  setPassword("");
                  setSetup(result);
                });
              }}
            >
              <label>
                Confirm your password
                <input
                  type="password"
                  autoComplete="current-password"
                  minLength={12}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </label>
              <button className="academy-button" disabled={busy}>
                Connect authenticator
              </button>
            </form>
          </>
        ) : !enabled && setup ? (
          <>
            <ol>
              <li>
                In your authenticator app, add a time-based account named
                JATHLETEB.
              </li>
              <li>
                Enter this setup key, or open the setup link on the device with
                your authenticator.
              </li>
            </ol>
            <code className="coach-setup-key">{setup.secret}</code>
            <a className="text-link" href={setup.uri}>
              Open in authenticator app
            </a>
            <p>
              Keep this key private. Enter the six-digit code from the app to
              finish.
            </p>
            <form
              className="academy-form"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  const result = await api<MfaSession>(
                    "/auth/mfa/confirm",
                    "POST",
                    { code },
                  );
                  setSetup(null);
                  setCode("");
                  onSession(result);
                });
              }}
            >
              <label>
                Authenticator code
                <input
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  minLength={6}
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                />
              </label>
              <button className="academy-button" disabled={busy}>
                Finish security setup
              </button>
            </form>
          </>
        ) : (
          <>
            <p>
              {verified
                ? "Your authenticator is connected. To replace your backup codes, confirm your password and enter a fresh authenticator code or an unused backup code. Previous backup codes will stop working."
                : "Enter a code from your authenticator app, or one of your unused backup codes."}
            </p>
            <form
              className="academy-form"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  if (verified) {
                    const result = await api<{ recoveryCodes: string[] }>(
                      "/auth/mfa/recovery-codes",
                      "POST",
                      { password, code },
                    );
                    onSession({
                      user,
                      recoveryCodes: result.recoveryCodes,
                    });
                  } else
                    onSession(
                      await api<MfaSession>("/auth/mfa/verify", "POST", {
                        code,
                      }),
                    );
                  setPassword("");
                  setCode("");
                });
              }}
            >
              {verified && (
                <label>
                  Confirm your password
                  <input
                    type="password"
                    autoComplete="current-password"
                    minLength={12}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </label>
              )}
              <label>
                Authenticator or backup code
                <input
                  autoComplete="one-time-code"
                  minLength={6}
                  maxLength={64}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                />
              </label>
              <button className="academy-button" disabled={busy}>
                {verified ? "Replace backup codes" : "Verify and continue"}
              </button>
            </form>
            <p>
              If you have lost your authenticator and all backup codes, contact
              the site operator for identity-checked recovery. Resetting your
              password does not remove this check.
            </p>
            {verified && (
              <a className="text-link" href="/learn/admin">
                Back to coach studio
              </a>
            )}
          </>
        )}
        {!verified && !recoveryCodes.length && (
          <p>
            Security checks expire after 10 minutes.{" "}
            <a href="/learn/login">Sign in again</a> if needed.
          </p>
        )}
        <button
          type="button"
          className="academy-secondary"
          disabled={busy}
          onClick={onExit}
        >
          Sign out
        </button>
      </section>
    </main>
  );
}
