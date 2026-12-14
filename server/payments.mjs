import { randomUUID } from "node:crypto";
import { z } from "zod";
import { fail } from "./security.mjs";
import { applyCoachingEvent, liveMode } from "./coaching.mjs";
import { resolveCoursePriceId } from "./course-prices.mjs";
import { lockAccount, finishCheckout } from "./account.mjs";
import {
  CONSENT_VERSION,
  purchaseNotices,
  requireConsent,
} from "./consent.mjs";

export async function paymentRoutes(
  app,
  { db, config, stripe, confirmations },
) {
  app.post(
    "/api/checkout",
    { preHandler: app.requireUser },
    async (request) => {
      const attempt = await db.transaction(async (tx) => {
        await lockAccount(tx, request);
        if (!stripe || !config.stripeWebhookSecret)
          fail(
            503,
            "Stripe test payments are not connected yet. No payment has been taken.",
          );
        if (!request.user.verified)
          fail(403, "Verify your email before purchasing.");
        const { courseId } = z
          .object({ courseId: z.string().max(100), consent: z.unknown() })
          .parse(request.body);
        requireConsent(request.body, fail);
        const course = (
          await tx.query(
            "SELECT * FROM courses WHERE id=$1 AND published AND NOT sample",
            [courseId],
          )
        ).rows[0];
        const priceId = resolveCoursePriceId(course, config);
        if (!priceId)
          fail(409, "This programme is not available for purchase yet.");
        // Each customised order pays for one delivered plan, so it can be bought
        // again once the previous plan has been sent. Other products are owned.
        if (course.product === "customised") {
          if (
            (
              await tx.query(
                "SELECT 1 FROM orders o WHERE o.user_id=$1 AND o.course_id=$2 AND o.status='paid' AND NOT EXISTS(SELECT 1 FROM plan_reviews p WHERE p.order_id=o.id)",
                [request.user.id, courseId],
              )
            ).rows[0]
          )
            fail(
              409,
              "You already have a customised plan waiting. Send your training details and Josh will prepare it.",
            );
        } else if (
          (
            await tx.query(
              "SELECT 1 FROM enrolments WHERE user_id=$1 AND course_id=$2 AND active AND source='stripe'",
              [request.user.id, courseId],
            )
          ).rows[0]
        )
          fail(409, "You already have access to this programme.");
        const kind = course.product;
        const pending = (
          await tx.query(
            "SELECT * FROM orders WHERE user_id=$1 AND course_id=$2 AND status='pending'",
            [request.user.id, courseId],
          )
        ).rows[0];
        if (pending)
          await tx.query(
            "UPDATE orders SET consent_at=now(),consent_version=$2,consent_kind=$3 WHERE id=$1",
            [pending.id, CONSENT_VERSION, kind],
          );
        if (pending?.session_id) {
          const previous = await stripe.checkout.sessions.retrieve(
            pending.session_id,
          );
          if (previous.status === "open" && previous.url)
            return { url: previous.url };
          if (previous.status === "expired")
            await tx.query(
              "UPDATE orders SET status='failed' WHERE id=$1 AND status='pending'",
              [pending.id],
            );
          else
            fail(
              409,
              "Your payment is still being confirmed. Please check your account shortly.",
            );
        } else if (pending) return { id: pending.id };
        const id = randomUUID();
        const params = {
          mode: "payment",
          customer_email: request.user.email,
          line_items: [{ price: priceId, quantity: 1 }],
          client_reference_id: id,
          metadata: { orderId: id },
          custom_text: { submit: { message: purchaseNotices[kind] } },
          success_url: `${config.origin}/learn/account?checkout=success&order=${id}`,
          cancel_url: `${config.origin}/learn/courses?checkout=cancelled`,
        };
        await tx.query(
          "INSERT INTO orders(id,user_id,course_id,status,checkout_params,consent_at,consent_version,consent_kind) VALUES($1,$2,$3,'pending',$4,now(),$5,$6)",
          [id, request.user.id, courseId, params, CONSENT_VERSION, kind],
        );
        return { id };
      });
      return attempt.url
        ? { url: attempt.url }
        : finishCheckout(db, stripe, request, "orders", attempt.id);
    },
  );
  app.post(
    "/api/stripe/webhook",
    {
      config: {
        rateLimit: {
          max: 1000,
          timeWindow: "1 minute",
          // Visitor requests must never consume the payment delivery bucket.
          keyGenerator: (request) =>
            `stripe-webhook:${app.rateLimitIp(request)}`,
        },
      },
    },
    async (request) => {
      if (!stripe || !config.stripeWebhookSecret)
        fail(503, "Payments are not configured.");
      let event;
      try {
        event = stripe.webhooks.constructEvent(
          request.rawBody,
          request.headers["stripe-signature"],
          config.stripeWebhookSecret,
        );
      } catch {
        fail(400, "Invalid webhook signature.");
      }
      if (!event.id || !event.data?.object || typeof event.type !== "string")
        fail(400, "Invalid payment event.");
      const object = event.data.object;
      if (
        event.livemode !== liveMode(config) ||
        (object.livemode !== undefined && object.livemode !== event.livemode)
      )
        fail(400, "Payment environment mismatch.");
      await db.transaction(async (tx) => {
        const inserted = await tx.query(
          "INSERT INTO stripe_events(id) VALUES($1) ON CONFLICT DO NOTHING RETURNING id",
          [event.id],
        );
        if (!inserted.rows[0]) return;
        const intent =
          typeof object.payment_intent === "string"
            ? object.payment_intent
            : object.payment_intent?.id;
        const owners = (
          await tx.query(
            `SELECT user_id FROM orders WHERE (id=$1 AND session_id=$2) OR payment_intent=$3
          UNION SELECT user_id FROM coaching_orders WHERE (id=$4 AND session_id=$2) OR payment_intent=$3 OR subscription_id=$2`,
            [
              object.metadata?.orderId ?? "",
              object.id,
              intent ?? null,
              object.metadata?.coachingOrderId ?? "",
            ],
          )
        ).rows
          .map((row) => row.user_id)
          .filter(Boolean);
        if (owners.length)
          await tx.query(
            "SELECT id FROM users WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE",
            [owners],
          );
        // A partial coaching refund may arrive while fulfilment is assigning
        // the intent. Neither transaction can see the other's uncommitted row.
        // Serialize by intent even when no order is linked to it yet.
        if (
          intent &&
          (object.metadata?.coachingOrderId ||
            event.type === "charge.refunded" ||
            event.type === "charge.dispute.created")
        )
          await tx.query(
            "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
            [intent],
          );
        if (await applyCoachingEvent(tx, event, config)) return;
        if (
          [
            "checkout.session.completed",
            "checkout.session.async_payment_succeeded",
          ].includes(event.type) &&
          object.payment_status === "paid"
        ) {
          if (!object.metadata?.orderId) return;
          if (!intent) fail(400, "The payment reference is missing.");
          if (
            object.mode !== "payment" ||
            object.client_reference_id !== object.metadata.orderId ||
            object.livemode !== event.livemode ||
            !Number.isSafeInteger(object.amount_total) ||
            object.amount_total <= 0 ||
            !/^[a-z]{3}$/.test(object.currency)
          )
            fail(400, "Payment does not match the course order.");
          // Lock payment state before order state in both handlers. Refund and
          // fulfilment events may arrive in either order or concurrently.
          await tx.query(
            "INSERT INTO stripe_payment_states(payment_intent,status) VALUES($1,'paid') ON CONFLICT DO NOTHING",
            [intent],
          );
          const paymentState = (
            await tx.query(
              "SELECT status FROM stripe_payment_states WHERE payment_intent=$1 FOR UPDATE",
              [intent],
            )
          ).rows[0];
          const order = (
            await tx.query(
              "SELECT * FROM orders WHERE id=$1 AND session_id=$2 FOR UPDATE",
              [object.metadata?.orderId ?? "", object.id],
            )
          ).rows[0];
          if (!order)
            fail(409, "The matching order is not ready. Retry this event.");
          // A late checkout replay must not reactivate a refunded/disputed order.
          if (order.status !== "pending") return;
          const revoked = paymentState.status !== "paid";
          // Use the signed payment event's time even on delayed delivery.
          // Fall back to confirmation time if the event has no timestamp.
          await tx.query(
            "UPDATE orders SET status=$5,amount=$1,currency=$2,payment_intent=$3,paid_at=COALESCE(to_timestamp($6),now()) WHERE id=$4",
            [
              object.amount_total,
              object.currency,
              intent,
              order.id,
              paymentState.status,
              Number.isSafeInteger(event.created) && event.created > 0
                ? event.created
                : null,
            ],
          );
          if (revoked || !order.user_id) return;
          await tx.query(
            // A new purchase starts its own refund window: forget an earlier open.
            "INSERT INTO enrolments(user_id,course_id,source,session_id) VALUES($1,$2,'stripe',$3) ON CONFLICT(user_id,course_id) DO UPDATE SET active=true,source='stripe',first_opened_at=CASE WHEN enrolments.session_id IS DISTINCT FROM EXCLUDED.session_id THEN NULL ELSE enrolments.first_opened_at END,session_id=EXCLUDED.session_id",
            [order.user_id, order.course_id, object.id],
          );
        }
        if (
          event.type === "checkout.session.async_payment_failed" ||
          event.type === "checkout.session.expired"
        )
          await tx.query(
            "UPDATE orders SET status='failed' WHERE session_id=$1 AND status='pending'",
            [object.id],
          );
        if (
          (event.type === "charge.refunded" && object.refunded) ||
          event.type === "charge.dispute.created"
        ) {
          if (!intent) fail(400, "The payment reference is missing.");
          await tx.query(
            "INSERT INTO stripe_payment_states(payment_intent,status) VALUES($1,$2) ON CONFLICT(payment_intent) DO UPDATE SET status=EXCLUDED.status",
            [
              intent,
              event.type === "charge.refunded" ? "refunded" : "disputed",
            ],
          );
          const order = (
            await tx.query(
              "UPDATE orders SET status=$1 WHERE payment_intent=$2 RETURNING *",
              [
                event.type === "charge.refunded" ? "refunded" : "disputed",
                intent,
              ],
            )
          ).rows[0];
          if (order)
            await tx.query(
              // A free level swap moves the paid enrolment to another programme
              // under the same session, so revoke by session, not by course.
              "UPDATE enrolments SET active=false WHERE user_id=$1 AND session_id=$2",
              [order.user_id, order.session_id],
            );
        }
      });
      void confirmations.run();
      return { received: true };
    },
  );
}
