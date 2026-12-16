import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { Order } from "../types";
import {
  PAYMENT_RETURN_TEXT,
  isValidOrderId,
  paymentReturnView,
} from "../returnState";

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
    [coachingChecked, setCoachingChecked] = useState(false),
    [lookupFailed, setLookupFailed] = useState(false),
    [refreshed, setRefreshed] = useState(false),
    [slow, setSlow] = useState(false);
  const refresh = useRef(onRefresh),
    settled = useRef(onSettled);
  useEffect(() => {
    refresh.current = onRefresh;
    settled.current = onSettled;
  });
  const validId = isValidOrderId(orderId);
  const order =
    kind === "course" ? orders.find((o) => o.id === orderId) : undefined;
  const status: Status = kind === "course" ? order?.status : coachingStatus;
  const found = kind === "course" ? Boolean(order) : Boolean(coachingStatus);
  const checked = kind === "course" ? refreshed : coachingChecked;
  const view = paymentReturnView({
    kind,
    orderId,
    found,
    status,
    checked,
    slow,
    lookupFailed: kind === "coaching" && lookupFailed,
  });
  // A course order can be missing from the dashboard for a moment right after
  // Checkout. Allow one refresh before deciding it is not the user's order.
  useEffect(() => {
    if (kind !== "course" || !validId || order || refreshed) return;
    let alive = true;
    void (async () => {
      try {
        await refresh.current();
      } catch {
        // A failed refresh still leaves the purchase history below accurate.
      }
      if (alive) setRefreshed(true);
    })();
    return () => {
      alive = false;
    };
  }, [kind, validId, orderId, order, refreshed]);
  // Coaching orders are read from /api/coaching. A well-formed id gets one
  // retry before it is reported as not found; malformed ids never request.
  useEffect(() => {
    if (kind !== "coaching" || !validId) return;
    setCoachingStatus(undefined);
    setCoachingChecked(false);
    setLookupFailed(false);
    let alive = true;
    void (async () => {
      let responses = 0;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const state = await api<{
            orders: { id: string; status: string }[];
          }>("/coaching");
          if (!alive) return;
          responses++;
          const match = state.orders.find((o) => o.id === orderId);
          if (match) {
            setCoachingStatus(match.status);
            return;
          }
        } catch {
          if (!alive) return;
        }
      }
      if (!alive) return;
      if (responses) setCoachingChecked(true);
      else setLookupFailed(true);
    })();
    return () => {
      alive = false;
    };
  }, [kind, orderId, validId]);
  // Only a real, known pending order is polled. Unknown or malformed ids never
  // start the timer, so they cannot look like a payment in progress.
  const watching = validId && found && status === "pending" && !slow;
  useEffect(() => {
    if (!watching) return;
    let alive = true,
      attempts = 0,
      running = false;
    const check = async () => {
      if (running) return;
      if (++attempts > ATTEMPTS) {
        clearInterval(timer);
        if (alive) setSlow(true);
        return;
      }
      running = true;
      try {
        if (kind === "course") await refresh.current();
        else {
          const state = await api<{ orders: { id: string; status: string }[] }>(
            "/coaching",
          );
          const match = state.orders.find((o) => o.id === orderId)?.status;
          if (alive && match && match !== "pending") {
            setCoachingStatus(match);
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
  const paid = view === "paid";
  return (
    <div
      className={`payment-return ${
        paid
          ? "academy-success"
          : ["stopped", "not-found", "lookup-error"].includes(view)
            ? "academy-error"
            : "academy-notice"
      }`}
      role="status"
    >
      {view === "paid" ? (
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
                  {PAYMENT_RETURN_TEXT.courseConfirmed}{" "}
                  {order?.title ?? "Your programme"} is unlocked.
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
            <p>{PAYMENT_RETURN_TEXT.coachingConfirmed}</p>
            <a className="academy-button" href="/learn/checkins">
              Go to check-ins
            </a>
          </>
        )
      ) : view === "stopped" ? (
        <p>{PAYMENT_RETURN_TEXT.stopped}</p>
      ) : view === "not-found" ? (
        <p>
          {PAYMENT_RETURN_TEXT.notFound} Check your purchase history below for
          the latest status, or return to the{" "}
          <a href="/learn/courses">programme catalogue</a>.
        </p>
      ) : view === "lookup-error" ? (
        <p>{PAYMENT_RETURN_TEXT.lookupError}</p>
      ) : view === "checking" ? (
        <p>{PAYMENT_RETURN_TEXT.checking}</p>
      ) : view === "still-confirming" ? (
        <p>
          {PAYMENT_RETURN_TEXT.stillConfirming} Your{" "}
          {kind === "course" ? "programme" : "coaching"} unlocks only once
          payment is confirmed, and your purchase history below shows the latest
          status.
        </p>
      ) : (
        <p>{PAYMENT_RETURN_TEXT.waiting}</p>
      )}
    </div>
  );
}
