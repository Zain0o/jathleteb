import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { Order } from "../types";

const INTERVAL = 2500,
  ATTEMPTS = 16;

/**
 * Shown at the top of the account page after returning from Stripe Checkout.
 * Returning never grants access by itself: this only watches for the signed
 * webhook to confirm the payment, then points the customer at what they bought.
 */
export function PaymentReturn({
  kind,
  orders,
  onRefresh,
  onConfirmed,
}: {
  kind: "course" | "coaching";
  orders: Order[];
  onRefresh: () => Promise<void>;
  onConfirmed?: () => void;
}) {
  const [coachingPaid, setCoachingPaid] = useState(false),
    [slow, setSlow] = useState(false);
  const refresh = useRef(onRefresh),
    confirmed = useRef(onConfirmed);
  refresh.current = onRefresh;
  confirmed.current = onConfirmed;
  const latest = orders[0];
  const paid = kind === "course" ? latest?.status === "paid" : coachingPaid;
  useEffect(() => {
    if (paid) return;
    let alive = true,
      attempts = 0,
      running = false;
    const timer = setInterval(async () => {
      if (running) return;
      if (++attempts > ATTEMPTS) {
        clearInterval(timer);
        setSlow(true);
        return;
      }
      running = true;
      try {
        if (kind === "course") await refresh.current();
        else {
          const state = await api<{ orders: { status: string }[] }>(
            "/coaching",
          );
          if (alive && state.orders[0]?.status === "paid") {
            setCoachingPaid(true);
            confirmed.current?.();
          }
        }
      } catch {
        // A failed status check is retried on the next tick.
      } finally {
        running = false;
      }
    }, INTERVAL);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [kind, paid]);
  return (
    <div
      className={`payment-return ${paid ? "academy-success" : "academy-notice"}`}
      role="status"
    >
      {paid ? (
        kind === "course" ? (
          <>
            <p>
              Payment confirmed. {latest?.title ?? "Your programme"} is
              unlocked.
            </p>
            {latest && (
              <a
                className="academy-button"
                href={`/learn/course/${latest.course_id}`}
              >
                Open programme
              </a>
            )}
          </>
        ) : (
          <>
            <p>
              Coaching payment confirmed. Weekly check-ins and private support
              are now available.
            </p>
            <a className="academy-button" href="/learn/checkins">
              Write your first check-in
            </a>
          </>
        )
      ) : slow ? (
        <p>
          Checkout is complete, but Stripe has not confirmed the payment yet.
          Some payment methods take longer. Your{" "}
          {kind === "course" ? "programme" : "coaching"} unlocks automatically
          once it is confirmed; you do not need to pay again.
        </p>
      ) : (
        <p>
          Checkout complete. Waiting for Stripe to confirm your payment. This
          usually takes a few seconds.
        </p>
      )}
    </div>
  );
}
