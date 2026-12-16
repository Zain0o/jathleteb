export type ReturnKind = "course" | "coaching";

export const CANCELLED_CHECKOUT_MESSAGE =
  "Checkout cancelled. You haven't been charged.";

/**
 * Reads the Stripe Checkout return state from the account page address.
 * Only the two return shapes set by the server are recognised.
 */
export function readCheckoutSuccess(
  search: string,
): { kind: ReturnKind; orderId: string | null } | null {
  const params = new URLSearchParams(search);
  const kind =
    params.get("checkout") === "success"
      ? ("course" as const)
      : params.get("coaching") === "confirmation-pending"
        ? ("coaching" as const)
        : null;
  return kind ? { kind, orderId: params.get("order") } : null;
}

export const orderIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidOrderId(
  value: string | null | undefined,
): value is string {
  return Boolean(value && orderIdPattern.test(value));
}

export function readCancelledCheckout(search: string): boolean {
  return new URLSearchParams(search).get("checkout") === "cancelled";
}

/** Removes only the checkout parameter, keeping other query values and the hash. */
export function clearCheckoutParameter(
  pathname: string,
  search: string,
  hash: string,
): string {
  const params = new URLSearchParams(search);
  params.delete("checkout");
  const query = params.toString();
  return `${pathname}${query ? `?${query}` : ""}${hash}`;
}

export const PAYMENT_RETURN_TEXT = {
  courseConfirmed: "Payment confirmed.",
  coachingConfirmed:
    "Coaching payment confirmed. Your current access is checked each time you use check-ins or private support.",
  stopped:
    "This payment was not completed or has been reversed, so nothing was unlocked. Your purchase history below shows its status.",
  notFound: "Order not found.",
  lookupError:
    "We couldn’t check this order right now. Your purchase history below shows the latest status.",
  checking: "Checking your order…",
  waiting:
    "Checkout complete. Waiting for Stripe to confirm your payment. This usually takes a few seconds.",
  stillConfirming:
    "Still confirming your payment. Some payment methods take longer.",
} as const;

export type PaymentReturnView =
  | "paid"
  | "stopped"
  | "not-found"
  | "checking"
  | "waiting"
  | "still-confirming"
  | "lookup-error";

/**
 * Decides what the payment return banner says. An unknown or malformed order
 * is only reported as not found once the order lookup has completed; a real
 * pending order waits, then says it is still confirming after polling ends.
 */
export function paymentReturnView(input: {
  kind: ReturnKind;
  orderId: string | null;
  found: boolean;
  status: string | undefined;
  checked: boolean;
  slow: boolean;
  lookupFailed?: boolean;
}): PaymentReturnView {
  const { orderId, found, status, checked, slow, lookupFailed } = input;
  if (!isValidOrderId(orderId)) return "not-found";
  if (!found)
    return lookupFailed ? "lookup-error" : checked ? "not-found" : "checking";
  if (status === "paid") return "paid";
  if (status && status !== "pending") return "stopped";
  if (status === "pending") return slow ? "still-confirming" : "waiting";
  return "checking";
}
