import { useState } from "react";
import type { User, Order } from "./types";
import { displayDate } from "./types";
import { BrandMark } from "../components/BrandMark";
export function Auth({
  mode,
  onSubmit,
  busy,
}: {
  mode: string;
  onSubmit: (path: string, b: unknown) => Promise<void>;
  busy: boolean;
}) {
  const register = mode === "register",
    forgot = mode === "forgot",
    reset = mode === "reset",
    verify = mode === "verify";
  return (
    <div className="academy-auth">
      <a href="/" className="academy-brand" aria-label="Jathleteb home">
        <BrandMark />
      </a>
      <p className="academy-notice">
        Platform preview · sample courses · no live sales
      </p>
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
      <p>
        {register
          ? "Create your account and explore the sample programmes."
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
              aria-describedby="password-help"
              autoComplete={
                register || reset ? "new-password" : "current-password"
              }
              minLength={12}
              maxLength={128}
              required
            />
            <span className="academy-help" id="password-help">
              At least 12 characters.
            </span>
          </label>
        )}
        <button className="academy-button" disabled={busy}>
          {busy
            ? "Please wait…"
            : register
              ? "Create account →"
              : forgot
                ? "Send reset link →"
                : reset
                  ? "Update password →"
                  : verify
                    ? "Verify email →"
                    : "Sign in →"}
        </button>
      </form>
      <div className="auth-links">
        {register ? (
          <a href="/learn/login">Already have an account? Sign in</a>
        ) : (
          <a href="/learn/register">Create an account</a>
        )}
        <a href="/learn/forgot">Forgot your password?</a>
        <a href="/learn/demo">Explore the sample workspace →</a>
      </div>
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
}: {
  user: User;
  orders: Order[];
  onSave: (name: string) => void;
  onResend: () => void;
  busy: boolean;
  demo: boolean;
}) {
  const [name, setName] = useState(user.name);
  return (
    <>
      <div className="academy-heading">
        <h1>
          YOUR ACCOUNT<span>.</span>
        </h1>
        <p>Your details and programme purchases.</p>
      </div>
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
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              required
            />
          </label>
          <label>
            Email
            <input value={user.email} readOnly />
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
            Save profile →
          </button>
          <a href="/learn/forgot">Reset your password ↗</a>
        </form>
        <section className="academy-history">
          <h2>PURCHASE HISTORY</h2>
          {new URLSearchParams(location.search).get("checkout") ===
            "success" && (
            <p className="academy-notice">
              Checkout returned successfully. Programme access is granted only
              after Stripe confirms payment.
            </p>
          )}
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
                No purchases yet. Sample enrolments do not create payment
                records.
              </p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
