import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { Order } from "../types";

const INTERVAL = 2500,
  ATTEMPTS = 16;
type Status = string | undefined;

/**
 * Shown at the top of the account page after returning from Stripe Checkout.
 * Returning never grants access by itself: this only watches the order named
 * in the return address until the signed webhook settles it, then points the
 * customer at what they bought.
 */
export function PaymentReturn({
  kind,
  orderId,
  orders,
  onRefresh,
  onSettled,
}: {
  kind: "course" | "coaching";
  orderId: string | null;
  orders: Order[];
  onRefresh: () => Promise<void>;
  onSettled?: () => void;
}) {
  const [coachingStatus, setCoachingStatus] = useState<Status>(),
    [slow, setSlow] = useState(false);
  const refresh = useRef(onRefresh),
    settled = useRef(onSettled);
  useEffect(() => {
    refresh.current = onRefresh;
    settled.current = onSettled;
  });
  const order =
    kind === "course" ? orders.find((o) => o.id === orderId) : undefined;
  const status: Status = kind === "course" ? order?.status : coachingStatus;
  const paid = status === "paid";
  // Anything other than pending or paid is final: the payment did not go
  // through or was reversed.
  const stopped = Boolean(status) && !paid && status !== "pending";
  const watching = Boolean(orderId) && !paid && !stopped;
  useEffect(() => {
    if (!watching) return;
    let alive = true,
      attempts = 0,
      running = false;
    const check = async () => {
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
          const state = await api<{ orders: { id: string; status: string }[] }>(
            "/coaching",
          );
          const found = state.orders.find((o) => o.id === orderId)?.status;
          if (alive && found && found !== "pending") {
            setCoachingStatus(found);
            settled.current?.();
          }
        }
      } catch {
        // A failed status check is retried on the next tick.
      } finally {
        running = false;
      }
    };
    const timer = setInterval(check, INTERVAL);
    void check();
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [kind, orderId, watching]);
  return (
    <div
      className={`payment-return ${paid ? "academy-success" : stopped ? "academy-error" : "academy-notice"}`}
      role="status"
    >
      {paid ? (
        kind === "course" ? (
          <>
            {order?.product === "customised" ? (
              <>
                <p>
                  Payment confirmed. Send Josh your training details and he will
                  prepare your plan.
                </p>
                <a className="academy-button" href="/learn/training">
                  Send your training details
                </a>
              </>
            ) : (
              <>
                <p>
                  Payment confirmed. {order?.title ?? "Your programme"} is
                  unlocked.
                </p>
                {order && (
                  <a
                    className="academy-button"
                    href={`/learn/course/${order.course_id}`}
                  >
                    Open programme
                  </a>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <p>
              Coaching payment confirmed. Your current access is checked each
              time you use check-ins or private support.
            </p>
            <a className="academy-button" href="/learn/checkins">
              Go to check-ins
            </a>
          </>
        )
      ) : stopped ? (
        <p>
          This payment was not completed or has been reversed, so nothing was
          unlocked. Your purchase history below shows its status.
        </p>
      ) : slow || !orderId ? (
        <p>
          Stripe has not confirmed this payment yet. Some payment methods take
          longer. Your {kind === "course" ? "programme" : "coaching"} unlocks
          only once payment is confirmed, and your purchase history below shows
          the latest status.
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
