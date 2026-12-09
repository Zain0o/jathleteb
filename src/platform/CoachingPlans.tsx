import { useEffect, useState } from "react";
import { api } from "./api";
import type { User } from "./types";
import { displayDate } from "./types";
import { onlineCoaching } from "../data";
import { purchaseConsent } from "./consent";

type CoachingPlanId = "four-week" | "monthly" | "twelve-week";
const coachingPlans: Record<
  CoachingPlanId,
  { title: string; price: string; term: string }
> = {
  "four-week": {
    title: "4-week coaching",
    price: "£200",
    term: "one payment · 28 days of coaching access",
  },
  monthly: {
    title: "Monthly coaching",
    price: "£200",
    term: "per month · renews monthly until cancelled",
  },
  "twelve-week": {
    title: "12-week coaching",
    price: "£500",
    term: "one payment · 84 days of coaching access",
  },
};
type CoachingOrder = {
  id: string;
  plan: CoachingPlanId;
  amount: number;
  currency: string;
  status: string;
  created_at: string;
  recurring: boolean;
};
type CoachingState = {
  checkout: "not-connected" | "test" | "live";
  /** The plans on sale now, from the server's Stripe configuration. */
  plans?: CoachingPlanId[];
  orders: CoachingOrder[];
};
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
  async function openPayment(plan: CoachingPlanId | "portal") {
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
    }
  }
  const connected = state && state.checkout !== "not-connected";
  return (
    <section
      className="academy-form coaching-purchase"
      aria-labelledby={
        history ? "coaching-history-title" : "coaching-plans-title"
      }
    >
      <h2 id={history ? "coaching-history-title" : "coaching-plans-title"}>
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
          {user?.verified && connected && (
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
            {(state?.plans ?? (["four-week", "twelve-week"] as const))
              .map((id) => ({ id, ...coachingPlans[id] }))
              .map((plan) => (
                <article key={plan.id}>
                  <h3>{plan.title}</h3>
                  <p>
                    <strong>{plan.price}</strong>
                  </p>
                  <p className="academy-help">{plan.term}</p>
                  {!user ? (
                    <a href="/learn/login" className="academy-secondary">
                      Sign in to choose
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="academy-button"
                      aria-describedby={
                        consented ? undefined : "coaching-consent"
                      }
                      disabled={
                        !connected ||
                        !user.verified ||
                        !consented ||
                        busy !== null
                      }
                      onClick={() => void openPayment(plan.id)}
                    >
                      {busy === plan.id
                        ? "Opening secure checkout…"
                        : !connected
                          ? "Checkout not available yet"
                          : state?.checkout === "test"
                            ? "Try test checkout"
                            : "Continue to secure checkout"}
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
                    <h4>{coachingPlans[o.plan]?.title ?? "Coaching"}</h4>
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
