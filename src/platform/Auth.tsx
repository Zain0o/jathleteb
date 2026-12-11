import { useEffect, useRef, useState } from "react";
import type { User, Order } from "./types";
import { displayDate } from "./types";
import { BrandMark } from "../components/BrandMark";
import { api } from "./api";
import { PolicyLinks } from "../legal/PolicyLinks";
import { CoachingPlans } from "./CoachingPlans";
import { LevelRetest } from "./LevelRetest";
import { DeleteAccount } from "./ui/DeleteAccount";
import { PaymentReturn } from "./ui/PaymentReturn";
export function Auth({
  mode,
  onSubmit,
  busy,
  error,
}: {
  mode: string;
  onSubmit: (path: string, b: unknown) => Promise<void>;
  busy: boolean;
  error: string;
}) {
  const register = mode === "register",
    forgot = mode === "forgot",
    reset = mode === "reset",
    verify = mode === "verify";
  const errorRef = useRef<HTMLParagraphElement>(null);
  // The submit button disables while busy, which drops keyboard focus. Move
  // focus to a new error beside the button so it is announced and visible on
  // small screens instead of rendering above the viewport.
  useEffect(() => {
    const alert = errorRef.current;
    if (!error || !alert) return;
    alert.focus({ preventScroll: true });
    // Centre it so the submit button below stays in view too.
    alert.scrollIntoView({ block: "center" });
  }, [error]);
  return (
    <div className="academy-auth">
      <a href="/" className="academy-brand" aria-label="Jathleteb home">
        <BrandMark />
      </a>
      <h1>
        {register
          ? "YOUR NEXT REP STARTS HERE."
          : forgot
            ? "GET BACK TO IT."
            : reset
              ? "A FRESH START."
              : verify
                ? "VERIFY YOUR EMAIL."
                : "WELCOME BACK."}
      </h1>
      {mode === "login" &&
        new URLSearchParams(location.search).get("account") === "deleted" && (
          <p className="academy-success" role="status">
            Your account and personal training data have been deleted. You are
            signed out on every device.
          </p>
        )}
      <p>
        {register
          ? "Create your account to manage your programmes and coaching."
          : forgot
            ? "We’ll send you a link to reset your password."
            : reset
              ? "Choose a new password for your account."
              : verify
                ? "Confirm your email to finish setting up your account."
                : "Your training is waiting for you."}
      </p>
      <form
        className="academy-form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void onSubmit(mode, {
            ...(register ? { name: f.get("name") } : {}),
            ...(!reset && !verify ? { email: f.get("email") } : {}),
            ...(!forgot && !verify ? { password: f.get("password") } : {}),
            ...(reset || verify
              ? { token: new URLSearchParams(location.search).get("token") }
              : {}),
          });
        }}
      >
        {register && (
          <label>
            Your name
            <input name="name" autoComplete="name" maxLength={80} required />
          </label>
        )}
        {!reset && !verify && (
          <label>
            Email address
            <input
              type="email"
              name="email"
              autoComplete="email"
              maxLength={254}
              required
            />
          </label>
        )}
        {!forgot && !verify && (
          <label>
            Password
            <input
              type="password"
              name="password"
              aria-label="Password"
              aria-describedby={register || reset ? "password-help" : undefined}
              autoComplete={
                register || reset ? "new-password" : "current-password"
              }
              minLength={12}
              maxLength={128}
              required
            />
            {(register || reset) && (
              <span className="academy-help" id="password-help">
                At least 12 characters.
              </span>
            )}
          </label>
        )}
        {error && (
          <p
            id="auth-error"
            className="academy-error"
            role="alert"
            tabIndex={-1}
            ref={errorRef}
          >
            {error}
          </p>
        )}
        <button
          className="academy-button"
          disabled={busy}
          aria-busy={busy || undefined}
          aria-describedby={error ? "auth-error" : undefined}
        >
          {busy
            ? "Please wait…"
            : register
              ? "Create account"
              : forgot
                ? "Send reset link"
                : reset
                  ? "Update password"
                  : verify
                    ? "Verify email"
                    : "Sign in"}
        </button>
      </form>
      <div className="auth-links">
        {register ? (
          <a href="/learn/login">Already have an account? Sign in</a>
        ) : (
          <a href="/learn/register">Create an account</a>
        )}
        {(forgot || reset || verify) && (
          <a href="/learn/login">Back to sign in</a>
        )}
        {mode === "login" && <a href="/learn/forgot">Forgot your password?</a>}
        <a href="/learn/demo">Explore the sample workspace</a>
      </div>
      <footer className="academy-auth-footer">
        <a
          href="/"
          className="academy-footer-brand"
          aria-label="Jathleteb home"
        >
          <BrandMark />
        </a>
        <PolicyLinks />
      </footer>
    </div>
  );
}
export function Account({
  user,
  orders,
  onSave,
  onResend,
  busy,
  demo,
  onDelete,
  onRefresh,
}: {
  user: User;
  orders: Order[];
  onSave: (name: string) => void;
  onResend: () => void;
  busy: boolean;
  demo: boolean;
  onDelete: (password: string) => Promise<void>;
  onRefresh: () => Promise<void>;
}) {
  const [name, setName] = useState(user.name);
  const [coachingRevision, setCoachingRevision] = useState(0);
  // Read the Checkout return once, then drop it from the address so a reload
  // or bookmark cannot replay a payment message.
  const [returned] = useState(() => {
    const params = new URLSearchParams(location.search);
    const kind =
      params.get("checkout") === "success"
        ? ("course" as const)
        : params.get("coaching") === "confirmation-pending"
          ? ("coaching" as const)
          : null;
    return kind ? { kind, orderId: params.get("order") } : null;
  });
  useEffect(() => {
    if (returned) history.replaceState({}, "", location.pathname);
  }, [returned]);
  const [supportUrl, setSupportUrl] = useState<string | null>(null);
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportError, setSupportError] = useState("");
  return (
    <>
      <div className="academy-heading">
        <h1>
          YOUR ACCOUNT<span>.</span>
        </h1>
        <p>Your details and programme purchases.</p>
      </div>
      {!demo && user.role === "coach" && (
        <p>
          <a className="text-link" href="/learn/security">
            Manage authenticator and backup codes
          </a>
        </p>
      )}
      {!demo && returned && (
        <PaymentReturn
          kind={returned.kind}
          orderId={returned.orderId}
          orders={orders}
          onRefresh={onRefresh}
          onSettled={() => setCoachingRevision((n) => n + 1)}
        />
      )}
      <div className="academy-two-columns">
        <form
          className="academy-form"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(name);
          }}
        >
          <h2>PROFILE</h2>
          <label>
            Name
            <input
              name="name"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              readOnly={demo}
              required
            />
          </label>
          <label>
            Email
            <input
              type="email"
              name="email"
              autoComplete="email"
              value={user.email}
              readOnly
            />
          </label>
          <p>
            {demo
              ? "Sample profile — no real account."
              : user.verified
                ? "Email verified."
                : "Email verification is pending. Use the link sent when you registered."}
          </p>
          {!demo && !user.verified && (
            <button
              type="button"
              className="academy-secondary"
              disabled={busy}
              onClick={onResend}
            >
              Resend verification email
            </button>
          )}
          <button className="academy-button" disabled={busy || demo}>
            Save profile
          </button>
          <a href="/learn/forgot">Reset your password</a>
        </form>
        <section className="academy-history">
          <h2>COURSE PURCHASE HISTORY</h2>
          {orders.length ? (
            orders.map((o) => (
              <article key={o.id}>
                <h3>{o.title ?? o.course_id}</h3>
                <p>
                  {o.amount === null
                    ? "Amount pending"
                    : new Intl.NumberFormat("en-GB", {
                        style: "currency",
                        currency: o.currency ?? "GBP",
                      }).format(o.amount / 100)}{" "}
                  · {o.status}
                </p>
                <time>{displayDate(o.created_at)}</time>
              </article>
            ))
          ) : (
            <div className="academy-empty">
              <p>
                No course purchases yet. Sample enrolments do not create payment
                records.
              </p>
            </div>
          )}
        </section>
      </div>
      <CoachingPlans
        user={user}
        demo={demo}
        history
        refreshKey={coachingRevision}
      />
      {!demo && user.verified && <LevelRetest />}
      <section className="academy-form" aria-labelledby="private-support-title">
        <h2 id="private-support-title">PRIVATE COACHING SUPPORT</h2>
        <p>
          WhatsApp support is for paid online coaching clients. Payment and
          current access are checked securely before the link is shared.
        </p>
        {demo ? (
          <p className="academy-help">
            WhatsApp access is unavailable in the sample workspace.
          </p>
        ) : (
          <>
            {supportError && (
              <p className="academy-error" role="alert">
                {supportError}
              </p>
            )}
            {!supportUrl ? (
              <button
                type="button"
                className="academy-button"
                disabled={busy || supportBusy || !user.verified}
                aria-busy={supportBusy || undefined}
                onClick={async () => {
                  setSupportBusy(true);
                  setSupportError("");
                  try {
                    const result = await api<{ url: string }>(
                      "/coaching/whatsapp",
                      "POST",
                      {},
                    );
                    const url = new URL(result.url);
                    if (
                      url.protocol !== "https:" ||
                      !["chat.whatsapp.com", "wa.me"].includes(url.hostname)
                    )
                      throw new Error("The support link could not be opened.");
                    setSupportUrl(result.url);
                  } catch (error) {
                    setSupportError((error as Error).message);
                  } finally {
                    setSupportBusy(false);
                  }
                }}
              >
                {supportBusy
                  ? "Checking coaching access…"
                  : "Access WhatsApp support"}
              </button>
            ) : (
              <a
                className="academy-button"
                href={supportUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open private WhatsApp support
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            )}
            {!user.verified && (
              <p className="academy-help">
                Verify your email before requesting coaching support.
              </p>
            )}
          </>
        )}
      </section>
      <DeleteAccount demo={demo} busy={busy} onDelete={onDelete} />
    </>
  );
}
