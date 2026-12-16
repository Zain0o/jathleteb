import { useEffect, useMemo, useRef, useState } from "react";
import qrcode from "qrcode-generator";
import { api } from "./api";
import type { User } from "./types";
import { BrandMark } from "../components/BrandMark";
import "./coach-security.css";

export type MfaSession = {
  user: User;
  csrf?: string;
  recoveryCodes?: string[];
};

// A verification link stays valid for 30 minutes, so one is sent
// automatically at most that often per browser tab.
const LINK_LIFETIME = 30 * 60 * 1000,
  STATUS_INTERVAL = 4000,
  STATUS_WINDOW = 10 * 60 * 1000;
const verificationRequests = new Map<string, Promise<void>>();
const verificationAccepted = new Map<string, number>();
const verificationKey = (id: string) => `jathleteb:verification-sent:${id}`;
function recentlySent(id: string) {
  let accepted = verificationAccepted.get(id) ?? 0;
  try {
    accepted = Math.max(
      accepted,
      Number(sessionStorage.getItem(verificationKey(id))) || 0,
    );
  } catch {
    /* Memory cache still works without storage. */
  }
  return (
    Number.isFinite(accepted) &&
    accepted > 0 &&
    accepted <= Date.now() &&
    Date.now() - accepted < LINK_LIFETIME
  );
}
function sendVerification(id: string, send: () => Promise<void>) {
  const pending = verificationRequests.get(id);
  if (pending) return pending;
  const request = Promise.resolve()
    .then(send)
    .then(() => {
      const accepted = Date.now();
      verificationAccepted.set(id, accepted);
      try {
        sessionStorage.setItem(verificationKey(id), String(accepted));
      } catch {
        /* Use the memory cache. */
      }
    })
    .finally(() => {
      verificationRequests.delete(id);
    });
  verificationRequests.set(id, request);
  return request;
}
const authenticatorApps = [
  "Apple Passwords (built into iPhone, iPad and Mac)",
  "Google Authenticator",
  "Microsoft Authenticator",
  "1Password",
  "Authy",
];

/** Drawn in the browser, so the setup key is never sent to a QR service. */
function QrCode({ value }: { value: string }) {
  const { size, path } = useMemo(() => {
    const code = qrcode(0, "M");
    code.addData(value);
    code.make();
    const count = code.getModuleCount();
    let d = "";
    for (let row = 0; row < count; row++)
      for (let column = 0; column < count; column++)
        if (code.isDark(row, column)) d += `M${column} ${row}h1v1h-1z`;
    return { size: count, path: d };
  }, [value]);
  // Four clear modules on every side, as scanners expect.
  return (
    <svg
      className="coach-qr-code"
      viewBox={`-4 -4 ${size + 8} ${size + 8}`}
      role="img"
      aria-label="QR code that adds JATHLETEB to your authenticator app"
      shapeRendering="crispEdges"
    >
      <rect x="-4" y="-4" width={size + 8} height={size + 8} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

/** Six-digit code entry that submits itself once the last digit is typed. */
function CodeInput({
  value,
  onChange,
  onComplete,
  disabled,
  label,
  errorId,
}: {
  value: string;
  onChange: (value: string) => void;
  onComplete: (value: string) => void;
  disabled: boolean;
  label: string;
  errorId?: string;
}) {
  return (
    <label className="coach-code-field">
      {label}
      <span className="coach-code-frame">
        <input
          className="coach-code-input"
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          placeholder="000000"
          value={value}
          disabled={disabled}
          autoFocus
          aria-invalid={errorId ? true : undefined}
          aria-describedby={errorId}
          onPaste={(e) => {
            // Read the clipboard directly so a pasted "123 456" is not cut to
            // five digits by maxlength before spaces and dashes are removed.
            e.preventDefault();
            if (disabled) return;
            const digits = e.clipboardData
              .getData("text")
              .replace(/[\s-]/g, "")
              .replace(/\D/g, "")
              .slice(0, 6);
            if (!digits) return;
            onChange(digits);
            if (digits.length === 6 && digits !== value) onComplete(digits);
          }}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
            onChange(digits);
            if (digits.length === 6 && digits !== value) onComplete(digits);
          }}
          required
        />
      </span>
    </label>
  );
}

export function CoachSecurity({
  user,
  recoveryCodes,
  devLink,
  onSession,
  onCodesSaved,
  onExit,
  onResend,
}: {
  user: User;
  recoveryCodes: string[];
  devLink?: string;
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
  const [copied, setCopied] = useState("");
  const [saved, setSaved] = useState(false);
  const [useBackup, setUseBackup] = useState(false);
  // True once this visit has started connecting an authenticator, so the
  // backup codes that follow are shown as the last step of that setup.
  const [enrolling, setEnrolling] = useState(false);
  const [sent, setSent] = useState<"sending" | "sent" | "failed">("sending");
  const [checkStopped, setCheckStopped] = useState(false);
  const pendingOperation = useRef(false);
  const session = useRef(onSession),
    resend = useRef(onResend);
  useEffect(() => {
    session.current = onSession;
    resend.current = onResend;
  });
  async function run(fn: () => Promise<void>) {
    if (pendingOperation.current) return;
    pendingOperation.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await fn();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      pendingOperation.current = false;
      setBusy(false);
    }
  }
  const enabled = user.mfa?.enabled;
  const verified = user.mfa?.verified;
  const awaitingEmail = !user.verified && !recoveryCodes.length;

  // Mark only accepted sends, and share an in-flight request across Strict
  // Mode's effect replay so the screen never claims an unfinished send worked.
  useEffect(() => {
    if (!awaitingEmail) return;
    if (recentlySent(user.id)) {
      setSent("sent");
      return;
    }
    let active = true;
    setSent("sending");
    sendVerification(user.id, () => resend.current()).then(
      () => {
        if (active) setSent("sent");
      },
      () => {
        if (active) setSent("failed");
      },
    );
    return () => {
      active = false;
    };
  }, [awaitingEmail, user.id]);

  // The link is usually opened in another tab or on a phone. Watch for the
  // account becoming verified so this screen moves on by itself.
  useEffect(() => {
    if (!awaitingEmail) return;
    const started = Date.now();
    let running = false,
      active = true;
    const timer = setInterval(async () => {
      if (running || document.hidden) return;
      if (Date.now() - started > STATUS_WINDOW) {
        clearInterval(timer);
        setCheckStopped(true);
        setError("This sign-in has expired. Sign in again to continue.");
        return;
      }
      running = true;
      try {
        const current = await api<{ user: User | null; csrf: string | null }>(
          "/session",
        );
        if (!active) return;
        if (!current.user || current.user.id !== user.id) {
          clearInterval(timer);
          setCheckStopped(true);
          setError("Your sign-in changed. Reload this page or sign in again.");
          return;
        }
        if (current.user.verified) {
          clearInterval(timer);
          session.current({
            user: current.user,
            csrf: current.csrf ?? undefined,
          });
        }
      } catch {
        // A failed check is retried on the next tick.
      } finally {
        running = false;
      }
    }, STATUS_INTERVAL);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [awaitingEmail, user.id]);

  const copy = (label: string, text: string) =>
    void run(async () => {
      await navigator.clipboard.writeText(text);
      setCopied(label);
    });
  const confirmSetup = (value: string) =>
    void run(async () => {
      try {
        const result = await api<MfaSession>("/auth/mfa/confirm", "POST", {
          code: value,
        });
        setSetup(null);
        onSession(result);
      } finally {
        setCode("");
      }
    });
  const verifyCode = (value: string) =>
    void run(async () => {
      try {
        onSession(
          await api<MfaSession>("/auth/mfa/verify", "POST", { code: value }),
        );
      } finally {
        setCode("");
      }
    });
  const step = recoveryCodes.length ? 3 : setup ? 2 : 1;
  return (
    <main className="academy auth-page">
      <section className="academy-auth coach-security">
        <a href="/" className="academy-brand" aria-label="Jathleteb home">
          <BrandMark />
        </a>
        {user.verified &&
          (!enabled || (enrolling && recoveryCodes.length > 0)) && (
            <p className="coach-security-step">
              Step {step} of 3 ·{" "}
              {step === 1
                ? "Confirm it’s you"
                : step === 2
                  ? "Connect your app"
                  : "Save your backup codes"}
            </p>
          )}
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
          <p id="coach-security-error" className="academy-error" role="alert">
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
              onClick={() => copy("codes", recoveryCodes.join("\n"))}
            >
              {copied === "codes" ? "Codes copied" : "Copy backup codes"}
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
            <p role="status">
              {sent === "sending"
                ? `Sending a verification link to ${user.email}…`
                : sent === "sent"
                  ? `We’ve sent a verification link to ${user.email}. Open it on any device and this page will continue by itself.`
                  : `We couldn’t send the verification link to ${user.email}. Try again below.`}
            </p>
            {devLink && (
              <p className="academy-notice">
                Local email preview:{" "}
                <a href={new URL(devLink).pathname + new URL(devLink).search}>
                  Verify email
                </a>
              </p>
            )}
            <p className="academy-help">
              The link works for 30 minutes. Check your junk folder if it hasn’t
              arrived after a minute.
            </p>
            <button
              type="button"
              className={
                sent === "failed" ? "academy-button" : "academy-secondary"
              }
              disabled={busy || sent === "sending" || checkStopped}
              onClick={() =>
                void run(async () => {
                  setSent("sending");
                  try {
                    await sendVerification(user.id, () => onResend());
                    setSent("sent");
                    setMessage("A new verification link is on its way.");
                  } catch (cause) {
                    setSent("failed");
                    throw cause;
                  }
                })
              }
            >
              {sent === "failed" ? "Send the link" : "Send it again"}
            </button>
            <button
              type="button"
              className="academy-secondary"
              onClick={() => location.reload()}
            >
              I’ve verified my email
            </button>
          </>
        ) : !enabled && !setup ? (
          <>
            <p>
              Coach accounts use an authenticator app as a second lock. First
              confirm your password; next you’ll scan a QR code with your phone.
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
                  setCode("");
                  setEnrolling(true);
                  setCopied("");
                  setSetup(result);
                });
              }}
            >
              <label>
                Your password
                <input
                  type="password"
                  autoComplete="current-password"
                  minLength={12}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoFocus
                  required
                />
              </label>
              <button className="academy-button" disabled={busy}>
                Continue
              </button>
            </form>
          </>
        ) : !enabled && setup ? (
          <>
            <div className="coach-connect">
              <div className="coach-qr">
                <QrCode value={setup.uri} />
                <p>Scan with your phone’s camera or your authenticator app.</p>
              </div>
              <div className="coach-connect-options">
                <a className="academy-button" href={setup.uri}>
                  Open in authenticator app
                </a>
                <p className="academy-help">
                  Use this button if your authenticator is on this device.
                </p>
                <details>
                  <summary>Can’t scan? Enter the key by hand</summary>
                  <p>
                    Add an account called JATHLETEB, choose time-based, and type
                    this key:
                  </p>
                  <code className="coach-setup-key">
                    {setup.secret.match(/.{1,4}/g)?.join(" ")}
                  </code>
                  <button
                    type="button"
                    className="academy-secondary"
                    onClick={() => copy("key", setup.secret)}
                  >
                    {copied === "key" ? "Key copied" : "Copy key"}
                  </button>
                </details>
                <details>
                  <summary>Which apps can I use?</summary>
                  <ul>
                    {authenticatorApps.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                  <p>Any app that makes six-digit, time-based codes works.</p>
                </details>
              </div>
            </div>
            <form
              className="academy-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (code.length === 6) confirmSetup(code);
              }}
            >
              <CodeInput
                label="Enter the six-digit code your app shows"
                value={code}
                onChange={setCode}
                onComplete={confirmSetup}
                disabled={busy}
                errorId={error ? "coach-security-error" : undefined}
              />
              <button
                className="academy-button"
                disabled={busy || code.length !== 6}
              >
                {busy ? "Checking…" : "Finish setup"}
              </button>
            </form>
            <p className="academy-help">
              Keep the QR code and key private: anyone who has them can make
              your codes.{" "}
              <button
                type="button"
                className="coach-inline-button"
                disabled={busy}
                onClick={() => {
                  setSetup(null);
                  setCode("");
                  setError("");
                  setCopied("");
                }}
              >
                Start again with a new key
              </button>
            </p>
          </>
        ) : verified ? (
          <>
            <p>
              Your authenticator is connected. To replace your backup codes,
              confirm your password and enter a fresh authenticator code or an
              unused backup code. Previous backup codes will stop working.
            </p>
            <form
              className="academy-form"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  const result = await api<{ recoveryCodes: string[] }>(
                    "/auth/mfa/recovery-codes",
                    "POST",
                    { password, code },
                  );
                  onSession({ user, recoveryCodes: result.recoveryCodes });
                  setPassword("");
                  setCode("");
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
                Replace backup codes
              </button>
            </form>
            <a className="text-link" href="/learn/admin">
              Back to coach studio
            </a>
          </>
        ) : (
          <>
            <form
              className="academy-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (useBackup || code.length === 6) verifyCode(code);
              }}
            >
              {useBackup ? (
                <label>
                  Backup code
                  <input
                    autoComplete="off"
                    disabled={busy}
                    minLength={6}
                    maxLength={64}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    autoFocus
                    required
                  />
                </label>
              ) : (
                <CodeInput
                  label="Enter the six-digit code from your authenticator app"
                  value={code}
                  onChange={setCode}
                  onComplete={verifyCode}
                  disabled={busy}
                  errorId={error ? "coach-security-error" : undefined}
                />
              )}
              <button
                className="academy-button"
                disabled={busy || (!useBackup && code.length !== 6)}
              >
                {busy ? "Checking…" : "Verify and continue"}
              </button>
            </form>
            <button
              type="button"
              className="coach-inline-button"
              disabled={busy}
              onClick={() => {
                setUseBackup(!useBackup);
                setCode("");
                setError("");
              }}
            >
              {useBackup
                ? "Use my authenticator app instead"
                : "Use a backup code instead"}
            </button>
            <p className="academy-help">
              If you have lost your authenticator and all backup codes, contact
              the site operator for identity-checked recovery. Resetting your
              password does not remove this check.
            </p>
          </>
        )}
        {!verified && !recoveryCodes.length && (
          <p className="academy-help">
            For your security this sign-in lasts 10 minutes.{" "}
            <a href="/learn/login">Sign in again</a> if it runs out.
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
