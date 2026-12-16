// Pure executable state model for checkout returns, webhook reconciliation and
// account-deletion session recovery. Production clients and server routes are
// exercised by their own contract tests; this module is the shared specification
// used by the fast-check property suites and the Mermaid statechart generator.

export const CHECKOUT_STATES = Object.freeze({
  none: "none",
  cancelled: "cancelled",
  notFound: "notFound",
  confirmed: "confirmed",
  stopped: "stopped",
  waiting: "waiting",
  slow: "slow",
});

export const ORDER_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const POLL_INTERVAL_MS = 2500;
export const POLL_ATTEMPTS = 16;

export const RETURN_MESSAGES = Object.freeze({
  confirmed: "Payment confirmed. Your purchase is unlocked.",
  stopped:
    "This payment was not completed or has been reversed, so nothing was unlocked.",
  waiting: "Checkout complete. Waiting for Stripe to confirm your payment.",
  slow: "Stripe has not confirmed this payment yet. Some payment methods take longer.",
  notFound: "Order not found. Check your purchase history below.",
  cancelled: "Checkout cancelled. You haven't been charged.",
  none: "No checkout return in progress.",
});

export const CHECKOUT_STATECHART = Object.freeze({
  id: "checkout-return-states",
  title: "Checkout return states",
  description:
    "Returning from Stripe never grants access by itself. Only a server-paid order is confirmed; malformed, unknown or stopped orders never poll.",
  states: [
    "entry",
    "orderReturn",
    CHECKOUT_STATES.none,
    CHECKOUT_STATES.cancelled,
    CHECKOUT_STATES.notFound,
    CHECKOUT_STATES.confirmed,
    CHECKOUT_STATES.stopped,
    CHECKOUT_STATES.waiting,
    CHECKOUT_STATES.slow,
  ],
  transitions: [
    { from: "[*]", to: "entry", label: "client loads return route" },
    {
      from: "entry",
      to: CHECKOUT_STATES.cancelled,
      label: "checkout=cancelled",
    },
    {
      from: "entry",
      to: "orderReturn",
      label: "checkout=success or coaching=confirmation-pending",
    },
    { from: "entry", to: CHECKOUT_STATES.none, label: "no return parameter" },
    {
      from: "orderReturn",
      to: CHECKOUT_STATES.notFound,
      label: "malformed or unknown order id",
    },
    {
      from: "orderReturn",
      to: CHECKOUT_STATES.confirmed,
      label: "server order status paid",
    },
    {
      from: "orderReturn",
      to: CHECKOUT_STATES.stopped,
      label: "failed refunded disputed or other final status",
    },
    {
      from: "orderReturn",
      to: CHECKOUT_STATES.waiting,
      label: "server order status pending",
    },
    {
      from: CHECKOUT_STATES.waiting,
      to: CHECKOUT_STATES.slow,
      label: "16 polls without settlement",
    },
    {
      from: CHECKOUT_STATES.waiting,
      to: CHECKOUT_STATES.confirmed,
      label: "server order becomes paid",
    },
    {
      from: CHECKOUT_STATES.waiting,
      to: CHECKOUT_STATES.stopped,
      label: "server order becomes final",
    },
    {
      from: CHECKOUT_STATES.notFound,
      to: CHECKOUT_STATES.notFound,
      label: "no polling and no access",
    },
    {
      from: CHECKOUT_STATES.stopped,
      to: CHECKOUT_STATES.stopped,
      label: "no polling and no access",
    },
    { from: CHECKOUT_STATES.confirmed, to: "[*]", label: "render confirmed" },
    {
      from: CHECKOUT_STATES.slow,
      to: "[*]",
      label: "render still confirming",
    },
    { from: CHECKOUT_STATES.cancelled, to: "[*]", label: "render cancelled" },
  ],
});

export function isValidOrderId(value) {
  return typeof value === "string" && ORDER_ID_PATTERN.test(value);
}

export function parseReturnSearch(search = "") {
  const params = new URLSearchParams(search);
  const checkout = params.get("checkout");
  const coaching = params.get("coaching");
  if (checkout === "success")
    return { kind: "course", orderId: params.get("order") };
  if (checkout === "cancelled") return { kind: "cancelled", orderId: null };
  if (coaching === "confirmation-pending")
    return { kind: "coaching", orderId: params.get("order") };
  return { kind: "none", orderId: null };
}

// Every URL shape emitted by server/payments.mjs and server/coaching.mjs.
export function classifyReturnUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl, "https://jathleteb.invalid");
  } catch {
    return "unhandled";
  }
  if (
    url.pathname === "/learn/account" &&
    url.searchParams.get("checkout") === "success"
  )
    return "course";
  if (
    url.pathname === "/learn/courses" &&
    url.searchParams.get("checkout") === "cancelled"
  )
    return "cancelled";
  if (
    url.pathname === "/learn/account" &&
    url.searchParams.get("coaching") === "confirmation-pending"
  )
    return "coaching";
  if (url.pathname === "/" && url.hash === "#coaching")
    return "coaching-cancelled";
  return "unhandled";
}

function emptyState(phase) {
  return {
    phase,
    paid: false,
    stopped: false,
    watching: false,
    polls: false,
    slow: false,
    grantsAccess: false,
    message: RETURN_MESSAGES[phase],
  };
}

export function derivePaymentReturn({
  kind,
  orderId,
  orders = [],
  slow = false,
  attempts = 0,
}) {
  if (kind === "cancelled") return { ...emptyState(CHECKOUT_STATES.cancelled) };
  if (kind !== "course" && kind !== "coaching")
    return { ...emptyState(CHECKOUT_STATES.none) };
  if (!isValidOrderId(orderId))
    return { ...emptyState(CHECKOUT_STATES.notFound) };
  const order = orders.find((candidate) => candidate?.id === orderId);
  if (!order) return { ...emptyState(CHECKOUT_STATES.notFound) };
  const status = order.status;
  if (status === "paid")
    return {
      ...emptyState(CHECKOUT_STATES.confirmed),
      paid: true,
    };
  if (status === "pending") {
    if (slow || attempts >= POLL_ATTEMPTS)
      return {
        ...emptyState(CHECKOUT_STATES.slow),
        slow: true,
      };
    return {
      ...emptyState(CHECKOUT_STATES.waiting),
      watching: true,
      polls: true,
    };
  }
  return {
    ...emptyState(CHECKOUT_STATES.stopped),
    stopped: true,
  };
}

export function pollPlan(state) {
  return {
    shouldPoll: state.polls === true && state.phase === CHECKOUT_STATES.waiting,
    maxAttempts: POLL_ATTEMPTS,
    intervalMs: POLL_INTERVAL_MS,
  };
}

export function createOrderWorld({ orders = {}, enrolments = {} } = {}) {
  return {
    orders: structuredClone(orders),
    paymentStates: {},
    events: {},
    enrolments: structuredClone(enrolments),
  };
}

function paymentIntentOf(object) {
  return typeof object.payment_intent === "string"
    ? object.payment_intent
    : object.payment_intent?.id;
}

export function applyWebhookEvent(world, event) {
  if (
    !event ||
    typeof event.id !== "string" ||
    typeof event.type !== "string" ||
    !event.data?.object
  )
    throw new Error("Invalid payment event.");
  if (world.events[event.id]) return world;
  const next = structuredClone(world);
  next.events[event.id] = true;
  const object = event.data.object;
  const intent = paymentIntentOf(object);
  if (
    [
      "checkout.session.completed",
      "checkout.session.async_payment_succeeded",
    ].includes(event.type) &&
    object.payment_status === "paid"
  ) {
    const orderId = object.metadata?.orderId;
    if (!orderId) return next;
    if (!intent) throw new Error("The payment reference is missing.");
    if (
      object.mode !== "payment" ||
      object.client_reference_id !== orderId ||
      !Number.isSafeInteger(object.amount_total) ||
      object.amount_total <= 0 ||
      !/^[a-z]{3}$/.test(object.currency ?? "")
    )
      throw new Error("Payment does not match the course order.");
    if (!(intent in next.paymentStates)) next.paymentStates[intent] = "paid";
    const paymentStatus = next.paymentStates[intent];
    const order = Object.values(next.orders).find(
      (candidate) =>
        candidate.id === orderId && candidate.sessionId === object.id,
    );
    if (!order)
      throw new Error("The matching order is not ready. Retry this event.");
    if (order.status !== "pending") return next;
    const revoked = paymentStatus !== "paid";
    order.status = paymentStatus;
    order.amount = object.amount_total;
    order.currency = object.currency;
    order.paymentIntent = intent;
    order.paidAt =
      Number.isSafeInteger(event.created) && event.created > 0
        ? event.created
        : null;
    if (revoked || !order.userId) return next;
    const key = `${order.userId}:${order.courseId}`;
    const prior = next.enrolments[key];
    next.enrolments[key] = {
      userId: order.userId,
      courseId: order.courseId,
      source: "stripe",
      active: true,
      firstOpenedAt:
        prior && prior.sessionId === object.id ? prior.firstOpenedAt : null,
      sessionId: object.id,
    };
    return next;
  }
  if (
    event.type === "checkout.session.async_payment_failed" ||
    event.type === "checkout.session.expired"
  ) {
    for (const order of Object.values(next.orders))
      if (order.sessionId === object.id && order.status === "pending")
        order.status = "failed";
    return next;
  }
  if (
    (event.type === "charge.refunded" && object.refunded) ||
    event.type === "charge.dispute.created"
  ) {
    if (!intent) throw new Error("The payment reference is missing.");
    const status = event.type === "charge.refunded" ? "refunded" : "disputed";
    next.paymentStates[intent] = status;
    for (const order of Object.values(next.orders))
      if (order.paymentIntent === intent) {
        order.status = status;
        for (const enrolment of Object.values(next.enrolments))
          if (
            enrolment.userId === order.userId &&
            enrolment.sessionId === order.sessionId
          )
            enrolment.active = false;
      }
    return next;
  }
  return next;
}
