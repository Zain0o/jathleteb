import { useEffect, useState } from "react";
import { api } from "./api";
import type { User } from "./types";
import { displayDate } from "./types";
import { checkout, onlineCoaching } from "../data";
import { purchaseConsent } from "./consent";

type CoachingOrder = {
  id: string;
  plan: "monthly" | "four-week" | "twelve-week";
  amount: number;
  currency: string;
  status: string;
  created_at: string;
  recurring: boolean;
};
type CoachingState = {
  checkout: "not-connected" | "test" | "live";
  orders: CoachingOrder[];
  full?: boolean;
  waitlisted?: boolean;
  monthlySales?: boolean;
  renewal?: { plan: "four-week" | "twelve-week"; endsAt: string } | null;
  progress?: {
    plan: "four-week" | "twelve-week";
    weeks: number;
    trainingWeek: number;
    repeats: number;
    endsAt: string;
  } | null;
};
type Plan = "monthly" | "four-week" | "twelve-week";
const planNames: Record<Plan, string> = {
  monthly: "Monthly coaching",
  "four-week": "4-week coaching",
  "twelve-week": "12-week coaching",
};
// Plan-builder answer 8: Josh updates a coaching plan every 4 weeks.
// TODO(Josh): his 4 Dec text says "whenever needed"; confirm the cadence.
const planUpdates = "plan updated every 4 weeks";
export function CoachingPlans({
  user,
  demo,
  history = false,
  refreshKey = 0,
}: {
  user: User | null;
  demo: boolean;
  history?: boolean;
  /** Changes when the purchase status should be fetched again. */
  refreshKey?: number;
}) {
  const [state, setState] = useState<CoachingState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [consented, setConsented] = useState(false);
  useEffect(() => {
    if (demo) return;
    let alive = true;
    void api<CoachingState>("/coaching")
      .then((s) => {
        if (alive) {
          setState(s);
          setError("");
        }
      })
      .catch(() => {
        if (alive)
          setError(
            "Coaching payments are unavailable right now. You can still enquire with Josh.",
          );
      });
    return () => {
      alive = false;
    };
  }, [demo, user?.id, refresh, refreshKey]);
  async function setWaitlist(join: boolean) {
    setBusy("waitlist");
    setError("");
    try {
      await api(
        "/coaching/waitlist",
        join ? "POST" : "DELETE",
        join ? {} : undefined,
      );
      setRefresh((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  async function openPayment(plan: Plan | "portal") {
    setBusy(plan);
    setError("");
    try {
      const result = await api<{ url: string }>(
        plan === "portal" ? "/coaching/portal" : "/coaching/checkout",
        "POST",
        plan === "portal" ? {} : { plan, consent: consented },
      );
      const url = new URL(result.url);
      if (
        url.protocol !== "https:" ||
        url.hostname !==
          (plan === "portal" ? "billing.stripe.com" : "checkout.stripe.com") ||
        url.username ||
        url.password
      )
        throw new Error("The payment page could not be opened.");
      location.assign(url.href);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
      // Coaching has just filled up: reload to show the waiting list. Other
      // failures keep their message on screen.
      if ((e as Error).message.includes("waiting list"))
        setRefresh((n) => n + 1);
    }
  }
  const connected = state && state.checkout !== "not-connected";
  // A full programme can still be renewed by a current client.
  const full = Boolean(state?.full) && !state?.renewal;
  return (
    <section
      className="academy-form coaching-purchase"
      aria-labelledby={
        history ? "coaching-history-title" : "coaching-plans-title"
      }
    >
      <h2
        tabIndex={-1}
        id={history ? "coaching-history-title" : "coaching-plans-title"}
      >
        {history ? "YOUR ONLINE COACHING" : "CHOOSE YOUR COACHING PLAN"}
      </h2>
      <p>
        Personal coaching is separate from courses. Weekly check-ins and private
        WhatsApp support require a confirmed, current coaching payment.
      </p>
      {!history && (
        <>
          <p>{onlineCoaching.focus}</p>
          <ul>
            {onlineCoaching.includes.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </>
      )}
      {demo ? (
        <p className="academy-notice">
          Sample workspace · coaching purchases are unavailable here.
        </p>
      ) : (
        <>
          {state?.checkout === "test" && (
            <p className="academy-notice">
              Stripe sandbox · test payments only. No real coaching service is
              purchased.
            </p>
          )}
          {!connected && (
            <p className="academy-help">
              Online payments are not connected. No payment has been taken.
            </p>
          )}
          {error && (
            <p role="alert" className="academy-error">
              {error}
            </p>
          )}
          {history && state?.progress && (
            <p className="academy-notice" role="status">
              You are on training week {state.progress.trainingWeek} of{" "}
              {state.progress.weeks}. Your{" "}
              {planNames[state.progress.plan].toLowerCase()} ends on{" "}
              {displayDate(state.progress.endsAt)}.
              {state.progress.repeats > 0 &&
                ` Josh has had you repeat ${state.progress.repeats === 1 ? "a week" : `${state.progress.repeats} weeks`} with fewer reps to build back up; check your plan for his update.`}
            </p>
          )}
          {state?.renewal && (
            <p className="academy-notice" role="status">
              Your {planNames[state.renewal.plan].toLowerCase()} ends on{" "}
              {displayDate(state.renewal.endsAt)}. Renew now to keep your
              check-ins and support going.
            </p>
          )}
          {full && (
            <div className="academy-notice coaching-full" role="status">
              <p>
                <strong>Coaching is full right now.</strong> There’s a short
                wait for the next place. Join the waiting list and Josh will
                contact you when one opens.
              </p>
              <p>
                In the meantime, a{" "}
                <a href={checkout.customised}>customised 7-day plan</a> or a{" "}
                <a href="/learn/courses">12-week programme</a> gets you training
                straight away.
              </p>
              {user?.verified && (
                <button
                  type="button"
                  className={
                    state?.waitlisted ? "academy-secondary" : "academy-button"
                  }
                  disabled={busy !== null}
                  onClick={() => void setWaitlist(!state?.waitlisted)}
                >
                  {busy === "waitlist"
                    ? "Saving…"
                    : state?.waitlisted
                      ? "You’re on the waiting list · Leave it"
                      : "Join the waiting list"}
                </button>
              )}
            </div>
          )}
          {user?.verified && connected && !full && (
            <label
              className="academy-checkbox purchase-consent"
              id="coaching-consent"
            >
              <input
                type="checkbox"
                checked={consented}
                onChange={(e) => setConsented(e.target.checked)}
              />
              <span>
                {purchaseConsent.coaching}{" "}
                <a href="/terms" target="_blank" rel="noopener">
                  Terms of use
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </span>
            </label>
          )}
          <div className="coaching-plan-grid">
            {(
              [
                ...(state?.monthlySales
                  ? [
                      {
                        id: "monthly",
                        title: "Monthly coaching",
                        price: "£200",
                        term: "per month · renews monthly until cancelled",
                      },
                    ]
                  : []),
                {
                  id: "four-week",
                  title: "4-week coaching",
                  price: "£200",
                  term: `one payment · 4 weeks of coaching · ${planUpdates}`,
                },
                {
                  id: "twelve-week",
                  title: "12-week coaching",
                  price: "£500",
                  term: `one payment · 12 weeks of coaching · ${planUpdates}`,
                },
              ] as { id: Plan; title: string; price: string; term: string }[]
            ).map((plan) => (
              <article key={plan.id}>
                <h3>{plan.title}</h3>
                <p>
                  <strong>{plan.price}</strong>
                </p>
                <p className="academy-help">{plan.term}</p>
                {!user ? (
                  <a href="/learn/login" className="academy-secondary">
                    Sign in to choose
                    <span className="sr-only"> {plan.title}</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    className="academy-button"
                    aria-describedby={
                      consented || full || !connected || !user.verified
                        ? undefined
                        : "coaching-consent"
                    }
                    disabled={
                      !connected ||
                      full ||
                      !user.verified ||
                      !consented ||
                      busy !== null
                    }
                    onClick={() => void openPayment(plan.id)}
                  >
                    {busy === plan.id
                      ? "Opening secure checkout…"
                      : full
                        ? "Coaching is full"
                        : state?.renewal
                          ? "Renew with secure checkout"
                          : !connected
                            ? "Checkout not available yet"
                            : state?.checkout === "test"
                              ? "Try test checkout"
                              : "Continue to secure checkout"}
                    <span className="sr-only"> · {plan.title}</span>
                  </button>
                )}
              </article>
            ))}
          </div>
          {user && !user.verified && (
            <p className="academy-help">
              Verify your email from your account before purchasing.
            </p>
          )}
          <div className="academy-row">
            {user && (
              <button
                type="button"
                className="academy-secondary"
                disabled={busy !== null}
                onClick={() => setRefresh((n) => n + 1)}
              >
                Refresh purchase status
              </button>
            )}
            {state?.orders.some((o) => o.recurring) && (
              <button
                type="button"
                className="academy-secondary"
                disabled={busy !== null || !user?.verified}
                onClick={() => void openPayment("portal")}
              >
                {busy === "portal"
                  ? "Opening billing…"
                  : "Manage subscription & payments"}
              </button>
            )}
          </div>
          {history && (
            <div className="academy-history">
              <h3>COACHING PURCHASE HISTORY</h3>
              {state?.orders.length ? (
                state.orders.map((o) => (
                  <article key={o.id}>
                    <h4>{planNames[o.plan]}</h4>
                    <p>
                      {new Intl.NumberFormat("en-GB", {
                        style: "currency",
                        currency: o.currency,
                      }).format(o.amount / 100)}{" "}
                      ·{" "}
                      {o.status === "paid"
                        ? "Payment confirmed · current access checked when used"
                        : o.status}
                    </p>
                    <time>{displayDate(o.created_at)}</time>
                    <p className="academy-help">Order {o.id}</p>
                  </article>
                ))
              ) : (
                <p>No coaching purchases yet.</p>
              )}
            </div>
          )}
        </>
      )}
      <a
        className="coaching-enquiry-link"
        href={onlineCoaching.enquiryUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        Ask Josh about coaching on Instagram
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </section>
  );
}
