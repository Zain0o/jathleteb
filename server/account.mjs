import { z } from "zod";
import { fail, passwordMatches } from "./security.mjs";

// Checkout and deletion use the same row lock. A concurrent checkout must finish
// before cleanup starts, or discover that the account no longer exists. Reject
// overlap instead of filling the shared pool with waiters behind a Stripe call.
export async function lockAccount(tx, request) {
  const user = (
    await tx.query("SELECT * FROM users WHERE id=$1 FOR UPDATE NOWAIT", [
      request.user.id,
    ])
  ).rows[0];
  if (
    !user ||
    !(
      await tx.query(
        "SELECT 1 FROM sessions WHERE user_id=$1 AND token_hash=$2 AND expires_at>now()",
        [user.id, request.session.token_hash],
      )
    ).rows[0]
  ) {
    fail(401, "Please sign in again to continue.");
  }
  return user;
}

const reference = (value) => (typeof value === "string" ? value : value?.id);
function rejectedCreation(error) {
  return (
    error.type === "StripeInvalidRequestError" &&
    [400, 404].includes(error.statusCode) &&
    Boolean(error.requestId) &&
    typeof error.param === "string" &&
    !/idempotency/i.test(error.param) &&
    error.code !== "idempotency_key_in_use"
  );
}
export async function resolveCheckoutSession(stripe, order) {
  if (!stripe)
    fail(503, "Payment cancellation is unavailable. Please try again later.");
  if (order.session_id)
    return stripe.checkout.sessions.retrieve(order.session_id);
  if (!order.checkout_params)
    fail(
      409,
      "A checkout needs reconciliation before your account can be deleted. Please contact support.",
    );
  // Stripe only guarantees retention of idempotency keys for at least 24h.
  // Never retry an uncertain old attempt with a key that could create a second session.
  if (Date.now() - new Date(order.created_at).getTime() >= 23 * 3600000)
    fail(
      409,
      "A previous checkout needs reconciliation. Please contact support before deleting your account.",
    );
  return stripe.checkout.sessions.create(order.checkout_params, {
    idempotencyKey: order.id,
  });
}

export async function finishCheckout(db, stripe, request, table, id) {
  if (!["orders", "coaching_orders"].includes(table))
    throw new Error("Invalid checkout table.");
  const session = await db.transaction(async (tx) => {
    await lockAccount(tx, request);
    const order = (
      await tx.query(
        `SELECT * FROM ${table} WHERE id=$1 AND user_id=$2 AND status='pending' FOR UPDATE`,
        [id, request.user.id],
      )
    ).rows[0];
    if (!order)
      fail(
        409,
        "This payment is already being processed. Please check your account.",
      );
    // The attempt was committed BEFORE calling Stripe. If this transaction
    // fails, the same stored parameters/key recover any unknown provider result.
    let result;
    try {
      result = await resolveCheckoutSession(stripe, order);
    } catch (error) {
      if (order.session_id || !rejectedCreation(error)) throw error;
      await tx.query(
        `UPDATE ${table} SET status='failed',checkout_params=NULL WHERE id=$1`,
        [id],
      );
      return { rejected: error };
    }
    await tx.query(
      `UPDATE ${table} SET session_id=$1,checkout_params=NULL WHERE id=$2`,
      [result.id, id],
    );
    return result;
  });
  if (session.rejected) throw session.rejected;
  if (session.status !== "open" || !session.url)
    fail(
      409,
      "Your payment is still being confirmed. Please check your account shortly.",
    );
  return { url: session.url };
}

async function stopBilling(tx, userId, stripe) {
  const checkouts = (
    await tx.query(
      `SELECT id,session_id,checkout_params,created_at,'course' AS kind,NULL::text AS plan FROM orders WHERE user_id=$1 AND status='pending'
    UNION ALL SELECT id,session_id,checkout_params,created_at,'coaching' AS kind,plan FROM coaching_orders WHERE user_id=$1 AND (status='pending' OR (plan='monthly' AND subscription_id IS NULL AND (session_id IS NOT NULL OR status='paid')))`,
      [userId],
    )
  ).rows;
  const subscriptions = new Set(
    (
      await tx.query(
        "SELECT subscription_id FROM coaching_orders WHERE user_id=$1 AND subscription_id IS NOT NULL",
        [userId],
      )
    ).rows.map((row) => row.subscription_id),
  );
  if (checkouts.some((row) => !row.session_id && !row.checkout_params))
    fail(
      409,
      "A checkout is still being prepared. Please try deleting your account again shortly.",
    );
  if ((checkouts.length || subscriptions.size) && !stripe)
    fail(
      503,
      "Payment cancellation is unavailable. Your account has not been deleted. Please try again or contact support.",
    );
  for (const checkout of checkouts) {
    const table = checkout.kind === "course" ? "orders" : "coaching_orders";
    let session;
    try {
      session = await resolveCheckoutSession(stripe, checkout);
    } catch (error) {
      if (checkout.session_id || !rejectedCreation(error)) throw error;
      await tx.query(
        `UPDATE ${table} SET status='failed',checkout_params=NULL WHERE id=$1`,
        [checkout.id],
      );
      continue;
    }
    await tx.query(
      `UPDATE ${table} SET session_id=$1,checkout_params=NULL WHERE id=$2`,
      [session.id ?? checkout.session_id, checkout.id],
    );
    if (session.status === "open") {
      try {
        session = await stripe.checkout.sessions.expire(
          session.id ?? checkout.session_id,
        );
      } catch (error) {
        // Payment can finish between retrieve and expire. Reconcile that state
        // before deciding whether a newly created subscription needs cancelling.
        if (error.type !== "StripeInvalidRequestError") throw error;
        session = await stripe.checkout.sessions.retrieve(
          session.id ?? checkout.session_id,
        );
      }
    }
    if (!["expired", "complete"].includes(session.status))
      fail(
        503,
        "Checkout cancellation could not be confirmed. Your account has not been deleted.",
      );
    if (
      session.status === "complete" &&
      checkout.kind === "coaching" &&
      checkout.plan === "monthly"
    ) {
      const id = reference(session.subscription);
      if (!id)
        fail(
          409,
          "Your coaching payment is still being confirmed. Please try deleting your account again shortly.",
        );
      subscriptions.add(id);
    }
  }
  for (const id of subscriptions) {
    const subscription = await stripe.subscriptions.retrieve(id);
    if (["canceled", "incomplete_expired"].includes(subscription.status))
      continue;
    const cancelled = await stripe.subscriptions.cancel(id, {
      invoice_now: false,
      prorate: false,
    });
    if (cancelled.status !== "canceled")
      fail(
        503,
        "Coaching cancellation could not be confirmed. Your account has not been deleted.",
      );
  }
}

export async function accountRoutes(app, { db, config, stripe }) {
  app.delete(
    "/api/account",
    {
      preHandler: app.requireUser,
      config: {
        rateLimit: {
          max: 5,
          timeWindow: "15 minutes",
          hook: "preHandler",
          keyGenerator: (request) =>
            request.user?.id ?? app.rateLimitIp(request),
        },
      },
    },
    async (request, reply) => {
      const { password } = z
        .object({
          password: z.string().min(1).max(128),
          confirmation: z.literal("DELETE"),
        })
        .strict()
        .parse(request.body);
      await db.transaction(async (tx) => {
        const user = await lockAccount(tx, request);
        if (!(await passwordMatches(password, user.password_hash)))
          fail(401, "Your current password is incorrect.");
        await stopBilling(tx, user.id, stripe);
        await tx.query(
          "UPDATE coaching_orders SET customer_id=NULL,checkout_params=NULL,confirmation_payload=NULL,confirmation_claim=NULL WHERE user_id=$1",
          [user.id],
        );
        await tx.query(
          "UPDATE orders SET checkout_params=NULL,confirmation_payload=NULL,confirmation_claim=NULL WHERE user_id=$1",
          [user.id],
        );
        await tx.query("DELETE FROM coach_audit WHERE user_id=$1", [user.id]);
        // Cascades remove sessions, verification/reset tokens, video grants,
        // enrolments, progress, workouts, skills and check-ins. Payment rows detach.
        await tx.query("DELETE FROM users WHERE id=$1", [user.id]);
      });
      reply.clearCookie(config.production ? "__Host-jathleteb" : "jathleteb", {
        path: "/",
      });
      return { ok: true };
    },
  );
}
