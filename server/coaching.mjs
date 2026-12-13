import { randomUUID } from "node:crypto";
import { z } from "zod";
import { fail } from "./security.mjs";
import { coachingProgress } from "./progress.mjs";
import { lockAccount, finishCheckout } from "./account.mjs";
import {
  CONSENT_VERSION,
  purchaseNotices,
  requireConsent,
} from "./consent.mjs";

const reference = (value) => (typeof value === "string" ? value : value?.id);
export const liveMode = (config) =>
  /^(sk|rk)_live_/.test(config.stripeKey ?? "");
const denied = () =>
  fail(
    403,
    "This benefit requires a confirmed, active online coaching payment.",
  );
// Monthly subscriptions are kept for existing subscribers only; new clients
// buy a one-off 4- or 12-week block (Josh, 4 December 2026).
const plans = (config) => ({
  monthly: {
    price: config.coachingMonthlyPriceId,
    amount: 20000,
    mode: "subscription",
  },
  "four-week": {
    price: config.coachingFourWeekPriceId,
    amount: 20000,
    mode: "payment",
    days: 28,
  },
  "twelve-week": {
    price: config.coachingTwelveWeekPriceId,
    amount: 50000,
    mode: "payment",
    days: 84,
  },
});
// A current client (paid current block or monthly subscription) can always
// renew, even while coaching is full or paused.
async function holdsPlace(db, userId) {
  return Boolean(
    (
      await db.query(
        `SELECT 1 FROM coaching_orders WHERE user_id=$1 AND status='paid' AND (plan='monthly'
          OR (plan='four-week' AND confirmed_at > now()-interval '28 days')
          OR (plan='twelve-week' AND confirmed_at > now()-interval '84 days')) LIMIT 1`,
        [userId],
      )
    ).rows[0],
  );
}
export const coachingCapacity = (config) =>
  // 0 pauses new coaching sales; an invalid value falls back to 25.
  Number.isInteger(config.coachingCapacity) && config.coachingCapacity >= 0
    ? config.coachingCapacity
    : 25;
// Clients currently holding a coaching place: a current one-off block, a paid
// monthly subscription, or a checkout started in the last 40 minutes (Checkout
// sessions for coaching expire after 32). The caller's own orders never count,
// so an active client can always renew.
async function placesTaken(db, userId) {
  return (
    await db.query(
      `SELECT count(DISTINCT user_id)::int AS n FROM coaching_orders WHERE user_id IS NOT NULL AND user_id IS DISTINCT FROM $1 AND (
        (status='paid' AND (plan='monthly'
          OR (plan='four-week' AND confirmed_at > now()-interval '28 days')
          OR (plan='twelve-week' AND confirmed_at > now()-interval '84 days')))
        OR (status='pending' AND created_at > now()-interval '40 minutes'))`,
      [userId ?? null],
    )
  ).rows[0].n;
}

export function validateCoachingConfig(config) {
  const ids = [
    config.coachingMonthlyPriceId,
    config.coachingFourWeekPriceId,
    config.coachingTwelveWeekPriceId,
  ].filter(Boolean);
  for (const id of ids)
    if (!/^price_[A-Za-z0-9]+$/.test(id))
      throw new Error("Invalid server-side coaching Price configuration.");
  if (new Set(ids).size !== ids.length)
    throw new Error("Coaching plans require distinct Stripe Prices.");
  if (!config.coachingWhatsappUrl) return;
  let url;
  try {
    url = new URL(config.coachingWhatsappUrl);
  } catch {
    throw new Error("Invalid private coaching destination configuration.");
  }
  const validPath =
    url.hostname === "chat.whatsapp.com"
      ? /^\/[A-Za-z0-9]{16,128}$/.test(url.pathname)
      : url.hostname === "wa.me" && /^\/[0-9]{6,15}$/.test(url.pathname);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.search ||
    url.hash ||
    !validPath
  )
    throw new Error("Invalid private coaching destination configuration.");
}

function matchingPrice(price, plan, config) {
  return (
    price?.id === plan.price &&
    price.active === true &&
    price.livemode === liveMode(config) &&
    price.currency === "gbp" &&
    price.unit_amount === plan.amount &&
    (plan.mode === "payment"
      ? price.type === "one_time"
      : price.type === "recurring" &&
        price.recurring?.interval === "month" &&
        price.recurring.interval_count === 1)
  );
}

// Billing identity and payment entitlement are independent: an unpaid or
// failed asynchronous payment can still leave a live recurring subscription.
async function recordCoachingBilling(tx, order, session, config) {
  const customer = reference(session.customer),
    subscription = reference(session.subscription);
  if (
    session.id !== order.session_id ||
    session.livemode !== liveMode(config) ||
    session.client_reference_id !== order.id ||
    session.metadata?.coachingOrderId !== order.id ||
    session.amount_total !== order.amount ||
    session.currency !== order.currency ||
    session.mode !== plans(config)[order.plan].mode ||
    !customer ||
    (order.plan === "monthly" && !subscription) ||
    (order.subscription_id && order.subscription_id !== subscription) ||
    (order.customer_id && order.customer_id !== customer)
  )
    fail(400, "Billing references do not match the coaching order.");
  const current = {
    ...order,
    subscription_id: subscription ?? null,
    customer_id: order.user_id ? customer : null,
  };
  await tx.query(
    "UPDATE coaching_orders SET subscription_id=$1,customer_id=$2 WHERE id=$3",
    [current.subscription_id, current.customer_id, order.id],
  );
  return current;
}
async function reconcileMonthlyBilling(tx, stripe, order, config) {
  if (order.subscription_id && order.customer_id) return order;
  if (!order.session_id)
    fail(
      409,
      "Your previous subscription needs reconciliation. Please contact support.",
    );
  const session = await stripe.checkout.sessions.retrieve(order.session_id);
  if (session.status === "complete")
    return recordCoachingBilling(tx, order, session, config);
  if (
    session.status === "expired" ||
    (session.status === "open" && order.status === "pending")
  )
    return null;
  fail(
    409,
    "Your coaching checkout needs reconciliation before another subscription can be created.",
  );
}

// Called only inside the existing signed, raw-body, idempotent webhook transaction.
export async function applyCoachingEvent(tx, event, config) {
  const object = event.data.object;
  const orderId = object.metadata?.coachingOrderId;
  if (
    orderId &&
    [
      "checkout.session.completed",
      "checkout.session.async_payment_failed",
    ].includes(event.type) &&
    object.payment_status !== "paid"
  ) {
    const order = (
      await tx.query(
        "SELECT * FROM coaching_orders WHERE id=$1 AND session_id=$2 FOR UPDATE",
        [orderId, object.id],
      )
    ).rows[0];
    if (!order) fail(409, "The coaching order is not ready. Retry this event.");
    if (event.livemode !== liveMode(config))
      fail(400, "Payment environment mismatch.");
    if (order.plan === "monthly")
      await recordCoachingBilling(tx, order, object, config);
    if (event.type === "checkout.session.completed") return true;
  }
  if (
    [
      "checkout.session.completed",
      "checkout.session.async_payment_succeeded",
    ].includes(event.type) &&
    orderId
  ) {
    if (object.payment_status !== "paid") return true;
    if (
      event.livemode !== liveMode(config) ||
      object.livemode !== liveMode(config)
    )
      fail(400, "Payment environment mismatch.");
    const intent = reference(object.payment_intent);
    if (intent) {
      await tx.query(
        "INSERT INTO stripe_payment_states(payment_intent,status) VALUES($1,'paid') ON CONFLICT DO NOTHING",
        [intent],
      );
      await tx.query(
        "SELECT status FROM stripe_payment_states WHERE payment_intent=$1 FOR UPDATE",
        [intent],
      );
    }
    const order = (
      await tx.query(
        "SELECT * FROM coaching_orders WHERE id=$1 AND session_id=$2 FOR UPDATE",
        [orderId, object.id],
      )
    ).rows[0];
    if (!order) fail(409, "The coaching order is not ready. Retry this event.");
    if (order.status !== "pending") return true;
    if (
      object.client_reference_id !== order.id ||
      object.amount_total !== order.amount ||
      object.currency !== order.currency ||
      object.mode !== plans(config)[order.plan].mode ||
      !reference(object.customer) ||
      (order.plan === "monthly" ? !reference(object.subscription) : !intent)
    )
      fail(400, "Payment does not match the coaching order.");
    let paymentState = intent
      ? (
          await tx.query(
            "SELECT status FROM stripe_payment_states WHERE payment_intent=$1",
            [intent],
          )
        ).rows[0]?.status
      : "paid";
    const block =
      intent &&
      (
        await tx.query(
          "SELECT reason FROM coaching_payment_blocks WHERE payment_intent=$1",
          [intent],
        )
      ).rows[0];
    if (block) paymentState = block.reason;
    await tx.query(
      `UPDATE coaching_orders SET status=$1,payment_intent=$2,subscription_id=$3,customer_id=$4,confirmed_at=now() WHERE id=$5`,
      [
        paymentState,
        intent ?? null,
        reference(object.subscription) ?? null,
        order.user_id ? reference(object.customer) : null,
        order.id,
      ],
    );
    return true;
  }
  if (
    [
      "checkout.session.async_payment_failed",
      "checkout.session.expired",
    ].includes(event.type) &&
    orderId
  ) {
    await tx.query(
      "UPDATE coaching_orders SET status='failed' WHERE id=$1 AND session_id=$2 AND status='pending'",
      [orderId, object.id],
    );
    return true;
  }
  if (
    (event.type === "charge.refunded" && object.amount_refunded > 0) ||
    event.type === "charge.dispute.created"
  ) {
    const intent = reference(object.payment_intent);
    if (!intent) return false;
    const state = event.type === "charge.refunded" ? "refunded" : "disputed";
    // Retain a revocation even when it arrives before the Checkout webhook.
    await tx.query(
      "INSERT INTO coaching_payment_blocks(payment_intent,reason) VALUES($1,$2) ON CONFLICT(payment_intent) DO UPDATE SET reason=EXCLUDED.reason",
      [intent, state],
    );
    const order = (
      await tx.query("SELECT id FROM coaching_orders WHERE payment_intent=$1", [
        intent,
      ])
    ).rows[0];
    if (!order) return false;
    await tx.query(
      "INSERT INTO stripe_payment_states(payment_intent,status) VALUES($1,$2) ON CONFLICT(payment_intent) DO UPDATE SET status=EXCLUDED.status",
      [intent, state],
    );
    await tx.query("UPDATE coaching_orders SET status=$1 WHERE id=$2", [
      state,
      order.id,
    ]);
    return true;
  }
  if (event.type === "customer.subscription.deleted") {
    // Metadata also handles cancellation delivered before Checkout completion.
    await tx.query(
      "UPDATE coaching_orders SET status='revoked' WHERE subscription_id=$1 OR (id=$2 AND plan='monthly')",
      [object.id, orderId ?? ""],
    );
  }
  return false;
}

async function paidIntent(stripe, id, order, config) {
  if (!id) denied();
  const intent = await stripe.paymentIntents.retrieve(id, {
    expand: ["latest_charge"],
  });
  const charge = intent.latest_charge;
  if (
    intent.status !== "succeeded" ||
    intent.livemode !== liveMode(config) ||
    intent.currency !== order.currency ||
    intent.amount_received !== order.amount ||
    reference(intent.customer) !== order.customer_id ||
    !charge ||
    typeof charge === "string" ||
    charge.paid !== true ||
    charge.refunded !== false ||
    charge.disputed !== false ||
    charge.amount_refunded !== 0 ||
    reference(charge.payment_intent) !== intent.id
  )
    denied();
  return intent.id;
}

export async function verifyCurrentPayment(stripe, order, config) {
  const plan = plans(config)[order.plan];
  if (
    !plan.price ||
    plan.price !== order.price_id ||
    order.amount !== plan.amount ||
    order.currency !== "gbp"
  )
    denied();
  const session = await stripe.checkout.sessions.retrieve(order.session_id, {
    expand: ["line_items"],
  });
  const items = session.line_items;
  if (
    session.status !== "complete" ||
    session.payment_status !== "paid" ||
    session.livemode !== liveMode(config) ||
    session.mode !== plan.mode ||
    session.client_reference_id !== order.id ||
    session.metadata?.coachingOrderId !== order.id ||
    reference(session.customer) !== order.customer_id ||
    items?.has_more !== false ||
    items.data.length !== 1 ||
    reference(items.data[0].price) !== order.price_id ||
    items.data[0].quantity !== 1 ||
    session.currency !== order.currency ||
    session.amount_total !== order.amount
  )
    denied();
  if (plan.days) {
    if (
      !order.confirmed_at ||
      Date.now() >=
        new Date(order.confirmed_at).getTime() + plan.days * 86400000 ||
      reference(session.payment_intent) !== order.payment_intent
    )
      denied();
    return paidIntent(stripe, order.payment_intent, order, config);
  }
  if (
    !order.subscription_id ||
    reference(session.subscription) !== order.subscription_id
  )
    denied();
  const subscription = await stripe.subscriptions.retrieve(
    order.subscription_id,
    { expand: ["latest_invoice"] },
  );
  const item = subscription.items?.data?.[0];
  const invoice = subscription.latest_invoice;
  const line = invoice?.lines?.data?.[0];
  if (
    subscription.status !== "active" ||
    subscription.pause_collection ||
    subscription.livemode !== liveMode(config) ||
    reference(subscription.customer) !== order.customer_id ||
    subscription.metadata?.coachingOrderId !== order.id ||
    subscription.items?.has_more !== false ||
    subscription.items.data.length !== 1 ||
    item?.quantity !== 1 ||
    reference(item?.price) !== order.price_id ||
    !item?.current_period_end ||
    item.current_period_end * 1000 <= Date.now() ||
    !invoice ||
    typeof invoice === "string" ||
    invoice.status !== "paid" ||
    invoice.livemode !== liveMode(config) ||
    invoice.amount_paid !== order.amount ||
    invoice.amount_remaining !== 0 ||
    invoice.currency !== order.currency ||
    reference(invoice.customer) !== order.customer_id ||
    reference(invoice.parent?.subscription_details?.subscription) !==
      order.subscription_id ||
    invoice.lines?.has_more !== false ||
    invoice.lines.data.length !== 1 ||
    line?.quantity !== 1 ||
    reference(line.pricing?.price_details?.price) !== order.price_id ||
    !line.period ||
    line.period.end !== item.current_period_end ||
    line.period.start * 1000 > Date.now() ||
    line.period.end * 1000 <= Date.now()
  )
    denied();
  // A subscription being "active", a zero-value invoice or a manual paid flag is insufficient.
  const payments = await stripe.invoicePayments.list({
    invoice: invoice.id,
    status: "paid",
    limit: 2,
  });
  const payment = payments.data?.[0];
  if (
    payments.has_more !== false ||
    payments.data.length !== 1 ||
    payment.status !== "paid" ||
    payment.livemode !== liveMode(config) ||
    payment.amount_paid !== order.amount ||
    payment.currency !== order.currency ||
    reference(payment.invoice) !== invoice.id ||
    payment.payment?.type !== "payment_intent"
  )
    denied();
  return paidIntent(
    stripe,
    reference(payment.payment.payment_intent),
    order,
    config,
  );
}

export async function requirePaidCoaching(request, { db, stripe, config }) {
  if (!request.user.verified) denied();
  const orders = (
    await db.query(
      "SELECT * FROM coaching_orders WHERE user_id=$1 AND status='paid' ORDER BY confirmed_at DESC LIMIT 10",
      [request.user.id],
    )
  ).rows;
  if (!orders.length) denied();
  if (!stripe || !config.stripeWebhookSecret)
    fail(503, "Online coaching is not connected yet.");
  let eligible = false;
  for (const order of orders) {
    let intent;
    try {
      intent = await verifyCurrentPayment(stripe, order, config);
    } catch (error) {
      if (error.statusCode === 403) continue;
      throw error;
    }
    // Recheck after provider reads: concurrent refund/cancellation must not reuse stale DB state.
    const current = (
      await db.query(
        `SELECT 1 FROM coaching_orders o WHERE o.id=$1 AND o.user_id=$2 AND o.status='paid'
        AND NOT EXISTS(SELECT 1 FROM stripe_payment_states p WHERE p.payment_intent=$3 AND p.status IN ('refunded','disputed'))
        AND NOT EXISTS(SELECT 1 FROM coaching_payment_blocks b WHERE b.payment_intent=$3)
        AND EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$4 AND s.user_id=$2 AND s.expires_at>now() AND u.verified)`,
        [order.id, request.user.id, intent, request.session.token_hash],
      )
    ).rows[0];
    if (current) {
      eligible = true;
      break;
    }
  }
  if (!eligible) denied();
}

export async function coachingRoutes(app, { db, config, stripe }) {
  app.decorate("requirePaidCoaching", (request) =>
    requirePaidCoaching(request, { db, stripe, config }),
  );
  const ready = () => {
    if (!stripe || !config.stripeWebhookSecret || !config.coachingWhatsappUrl)
      fail(503, "Online coaching is not connected yet.");
  };
  app.get("/api/coaching", async (request) => {
    const configured = Boolean(
      stripe &&
      config.stripeWebhookSecret &&
      config.coachingWhatsappUrl &&
      config.coachingFourWeekPriceId &&
      config.coachingTwelveWeekPriceId,
    );
    const orders = request.user
      ? (
          await db.query(
            "SELECT id,plan,amount,currency,status,confirmed_at,created_at,(plan='monthly' AND (subscription_id IS NOT NULL OR session_id IS NOT NULL)) AS recurring FROM coaching_orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100",
            [request.user.id],
          )
        ).rows
      : [];
    const userId = request.user?.id ?? null;
    const full =
      (await placesTaken(db, userId)) >= coachingCapacity(config) &&
      !(userId && (await holdsPlace(db, userId)));
    // Offer renewal in the last week of a current one-off block.
    const ending = userId
      ? (
          await db.query(
            `SELECT plan,confirmed_at + CASE plan WHEN 'four-week' THEN interval '28 days' ELSE interval '84 days' END AS ends_at
            FROM coaching_orders WHERE user_id=$1 AND status='paid' AND plan IN ('four-week','twelve-week')
            ORDER BY confirmed_at DESC LIMIT 1`,
            [userId],
          )
        ).rows[0]
      : null;
    const endsAt = ending && new Date(ending.ends_at).getTime();
    const waitlisted = userId
      ? Boolean(
          (
            await db.query("SELECT 1 FROM coaching_waitlist WHERE user_id=$1", [
              userId,
            ])
          ).rows[0],
        )
      : false;
    return {
      checkout: configured
        ? liveMode(config)
          ? "live"
          : "test"
        : "not-connected",
      orders,
      full,
      waitlisted,
      monthlySales: Boolean(config.coachingMonthlySales),
      progress: userId ? await coachingProgress(db, userId) : null,
      renewal:
        endsAt && endsAt > Date.now() && endsAt - Date.now() <= 7 * 86400000
          ? { plan: ending.plan, endsAt: new Date(endsAt).toISOString() }
          : null,
    };
  });
  // Coaching waiting list. Josh contacts people himself when a place opens.
  app.post(
    "/api/coaching/waitlist",
    {
      preHandler: app.requireUser,
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    },
    async (request) => {
      z.object({})
        .strict()
        .parse(request.body ?? {});
      if (!request.user.verified)
        fail(403, "Verify your email before joining the waiting list.");
      await db.query(
        "INSERT INTO coaching_waitlist(user_id) VALUES($1) ON CONFLICT DO NOTHING",
        [request.user.id],
      );
      return { waitlisted: true };
    },
  );
  app.delete(
    "/api/coaching/waitlist",
    { preHandler: app.requireUser },
    async (request) => {
      await db.query("DELETE FROM coaching_waitlist WHERE user_id=$1", [
        request.user.id,
      ]);
      return { waitlisted: false };
    },
  );
  app.post(
    "/api/admin/coaching/waitlist/:userId/contacted",
    { preHandler: app.requireCoach },
    async (request) => {
      z.object({})
        .strict()
        .parse(request.body ?? {});
      const updated = await db.query(
        "UPDATE coaching_waitlist SET contacted_at=coalesce(contacted_at,now()) WHERE user_id=$1 RETURNING user_id",
        [request.params.userId],
      );
      if (!updated.rows[0]) fail(404, "This person is no longer waiting.");
      return { ok: true };
    },
  );
  app.post(
    "/api/coaching/portal",
    {
      preHandler: app.requireUser,
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    },
    async (request) => {
      z.object({}).strict().parse(request.body);
      return db.transaction(async (tx) => {
        const user = await lockAccount(tx, request);
        if (!user.verified)
          fail(403, "Verify your email before managing billing.");
        if (!stripe) fail(503, "Coaching billing is not connected yet.");
        let order = (
          await tx.query(
            "SELECT * FROM coaching_orders WHERE user_id=$1 AND plan='monthly' AND (subscription_id IS NOT NULL OR session_id IS NOT NULL) ORDER BY created_at DESC LIMIT 1",
            [user.id],
          )
        ).rows[0];
        if (!order)
          fail(404, "You do not have a coaching subscription to manage.");
        order = await reconcileMonthlyBilling(tx, stripe, order, config);
        if (!order)
          fail(
            409,
            "Your coaching subscription is not ready for billing management.",
          );
        const subscription = await stripe.subscriptions.retrieve(
          order.subscription_id,
        );
        if (
          !subscription ||
          reference(subscription.customer) !== order.customer_id ||
          subscription.livemode !== liveMode(config)
        )
          fail(503, "Your coaching billing account could not be verified.");
        const portal = await stripe.billingPortal.sessions.create({
          customer: order.customer_id,
          return_url: `${config.origin}/learn/account`,
        });
        return { url: portal.url };
      });
    },
  );
  app.post(
    "/api/coaching/checkout",
    {
      preHandler: app.requireUser,
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    },
    async (request) => {
      const attempt = await db.transaction(async (tx) => {
        await lockAccount(tx, request);
        ready();
        if (!request.user.verified)
          fail(403, "Verify your email before purchasing.");
        const { plan: key } = z
          .object({
            plan: z.enum(["monthly", "four-week", "twelve-week"]),
            consent: z.unknown(),
          })
          .strict()
          .parse(request.body);
        requireConsent(request.body, fail);
        if (key === "monthly" && !config.coachingMonthlySales)
          fail(
            410,
            "Monthly coaching is no longer offered to new clients. Choose 4 weeks or 12 weeks.",
          );
        const plan = plans(config)[key];
        if (!plan.price) fail(503, "This coaching plan is not configured.");
        // Josh coaches a limited number of clients at a time. Serialise the
        // count with other checkouts so two buyers cannot take the last place.
        const capacity = await tx.query(
          "SELECT id FROM coaching_capacity WHERE id=1 FOR UPDATE",
        );
        if (!capacity.rows.length)
          fail(503, "Coaching capacity is unavailable.");
        if (
          !(await holdsPlace(tx, request.user.id)) &&
          (await placesTaken(tx, request.user.id)) >= coachingCapacity(config)
        )
          fail(
            409,
            "Online coaching is full right now. Join the waiting list and Josh will contact you when a place opens.",
          );
        const price = await stripe.prices.retrieve(plan.price);
        if (!matchingPrice(price, plan, config))
          fail(503, "This coaching plan is not configured correctly.");
        if (key === "monthly") {
          // A refund/revocation does not itself stop recurring billing. Check
          // every known subscription, including revoked/refunded orders.
          const previous = (
            await tx.query(
              "SELECT * FROM coaching_orders WHERE user_id=$1 AND plan='monthly' AND (subscription_id IS NOT NULL OR session_id IS NOT NULL OR status='paid')",
              [request.user.id],
            )
          ).rows;
          for (const saved of previous) {
            const order = await reconcileMonthlyBilling(
              tx,
              stripe,
              saved,
              config,
            );
            if (!order) continue;
            const subscription = await stripe.subscriptions.retrieve(
              order.subscription_id,
            );
            if (
              !subscription ||
              subscription.id !== order.subscription_id ||
              reference(subscription.customer) !== order.customer_id ||
              subscription.livemode !== liveMode(config)
            )
              fail(
                503,
                "Your existing subscription could not be verified. No new subscription was created.",
              );
            if (
              !["canceled", "incomplete_expired"].includes(subscription.status)
            )
              fail(
                409,
                "You already have a coaching subscription. Manage it from your account instead of purchasing again.",
              );
          }
        }
        const pending = (
          await tx.query(
            "SELECT * FROM coaching_orders WHERE user_id=$1 AND plan=$2 AND status='pending'",
            [request.user.id, key],
          )
        ).rows[0];
        if (pending)
          await tx.query(
            "UPDATE coaching_orders SET consent_at=now(),consent_version=$2 WHERE id=$1",
            [pending.id, CONSENT_VERSION],
          );
        if (pending?.session_id) {
          const previous = await stripe.checkout.sessions.retrieve(
            pending.session_id,
          );
          if (previous.status === "open" && previous.url)
            return { url: previous.url };
          if (previous.status === "expired")
            await tx.query(
              "UPDATE coaching_orders SET status='failed' WHERE id=$1 AND status='pending'",
              [pending.id],
            );
          else fail(409, "Your coaching payment is still being confirmed.");
        } else if (pending) return { id: pending.id };
        const id = randomUUID();
        const params = {
          mode: plan.mode,
          customer_email: request.user.email,
          client_reference_id: id,
          line_items: [{ price: plan.price, quantity: 1 }],
          metadata: { coachingOrderId: id },
          // All coaching sessions must expire within the 40-minute reservation,
          // including legacy monthly checkouts when explicitly enabled.
          expires_at: Math.floor(Date.now() / 1000) + 32 * 60,
          ...(plan.mode === "subscription"
            ? { subscription_data: { metadata: { coachingOrderId: id } } }
            : { customer_creation: "always" }),
          custom_text: { submit: { message: purchaseNotices.coaching } },
          success_url: `${config.origin}/learn/account?coaching=confirmation-pending&order=${id}`,
          cancel_url: `${config.origin}/#coaching`,
        };
        await tx.query(
          "INSERT INTO coaching_orders(id,user_id,plan,price_id,amount,currency,status,checkout_params,consent_at,consent_version) VALUES($1,$2,$3,$4,$5,'gbp','pending',$6,now(),$7)",
          [
            id,
            request.user.id,
            key,
            plan.price,
            plan.amount,
            params,
            CONSENT_VERSION,
          ],
        );
        return { id };
      });
      return attempt.url
        ? { url: attempt.url }
        : finishCheckout(db, stripe, request, "coaching_orders", attempt.id);
    },
  );
  app.post(
    "/api/coaching/whatsapp",
    {
      preHandler: app.requireUser,
      config: { rateLimit: { max: 12, timeWindow: "1 minute" } },
    },
    async (request, reply) => {
      z.object({}).strict().parse(request.body);
      ready();
      await requirePaidCoaching(request, { db, stripe, config });
      reply.header("Cache-Control", "private, no-store");
      reply.header("Vary", "Cookie, Origin");
      reply.header("Referrer-Policy", "no-referrer");
      return { url: config.coachingWhatsappUrl };
    },
  );
}
