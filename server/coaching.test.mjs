import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Stripe from "stripe";
import { openDatabase } from "./db.mjs";
import { openTestDatabase } from "./test-support/database.mjs";
import { buildApp } from "./app.mjs";
import { seedCourses } from "./seed.mjs";
import { validateCoachingConfig } from "./coaching.mjs";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";

const destination = "https://chat.whatsapp.com/" + "A".repeat(22); // Synthetic fixture; never a real invitation.
const copy = (object) => structuredClone(object);
test("versioned migrations preserve existing records and apply once across restarts", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "jathleteb-migration-"));
  const directory = path.join(root, "postgres");
  let db;
  try {
    const legacy = new PGlite(directory);
    await legacy.exec(
      await readFile(new URL("./schema.sql", import.meta.url), "utf8"),
    );
    await legacy.query(
      "INSERT INTO users(id,email,name,password_hash) VALUES('existing','existing@example.test','Existing user','fixture')",
    );
    await legacy.query(
      "INSERT INTO skills(id,user_id,name,value,unit,day) VALUES('legacy-skill','existing','Pull-ups',5,'reps','2026-10-01')",
    );
    await legacy.close();
    db = await openDatabase({ directory });
    assert.equal(
      (
        await db.query(
          "SELECT progress_revision FROM users WHERE id='existing'",
        )
      ).rows[0].progress_revision,
      0,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM schema_migrations WHERE version='0004-progress-reset'",
        )
      ).rows[0].n,
      1,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM skills WHERE id='legacy-skill' AND created_at IS NOT NULL",
        )
      ).rows[0].n,
      1,
    );
    assert.equal(
      (await db.query("SELECT count(*)::int AS count FROM users")).rows[0]
        .count,
      1,
    );
    await db.close();
    db = null;
    db = await openDatabase({ directory });
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS count FROM schema_migrations WHERE version IN ('0002-coaching-access','0003-video-playback')",
        )
      ).rows[0].count,
      2,
    );
    assert.equal(
      (await db.query("SELECT count(*)::int AS count FROM coaching_orders"))
        .rows[0].count,
      0,
    );
  } finally {
    if (db) await db.close();
    await rm(root, { recursive: true, force: true });
  }
});
test("coaching destination accepts only approved HTTPS WhatsApp formats", () => {
  for (const url of [
    "javascript:alert(1)",
    "https://attacker.invalid/group",
    "https://chat.whatsapp.com.attacker.invalid/" + "A".repeat(22),
    "https://user:password@chat.whatsapp.com/" + "A".repeat(22),
    destination + "?redirect=unsafe",
    destination + "#fragment",
  ])
    assert.throws(
      () => validateCoachingConfig({ coachingWhatsappUrl: url }),
      /Invalid private coaching/,
    );
  validateCoachingConfig({ coachingWhatsappUrl: destination });
  validateCoachingConfig({});
});

test("private WhatsApp access is a server-verified coaching payment entitlement", async (t) => {
  const directory = await mkdtemp(
    path.join(os.tmpdir(), "jathleteb-coaching-"),
  );
  const db = await openTestDatabase();
  await seedCourses(db);
  const sessions = new Map(),
    intents = new Map(),
    subscriptions = new Map(),
    payments = new Map();
  let sequence = 0,
    networkDown = false,
    ip = 0;
  const stripe = new Stripe("sk_test_local_fixture");
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: true,
    mediaDirectory: directory,
    stripeWebhookSecret: "whsec_local_fixture",
    coachingMonthlyPriceId: "price_CoachingMonthly",
    coachingFourWeekPriceId: "price_CoachingFour",
    coachingTwelveWeekPriceId: "price_CoachingBlock",
    // These tests cover existing monthly subscriptions, kept for legacy clients.
    coachingMonthlySales: true,
    coachingWhatsappUrl: destination,
  };
  const prices = {
    price_CoachingMonthly: {
      id: "price_CoachingMonthly",
      active: true,
      livemode: false,
      currency: "gbp",
      unit_amount: 20000,
      type: "recurring",
      recurring: { interval: "month", interval_count: 1 },
    },
    price_CoachingBlock: {
      id: "price_CoachingBlock",
      active: true,
      livemode: false,
      currency: "gbp",
      unit_amount: 50000,
      type: "one_time",
    },
  };
  prices.price_CoachingFour = {
    id: "price_CoachingFour",
    active: true,
    livemode: false,
    currency: "gbp",
    unit_amount: 20000,
    type: "one_time",
  };
  stripe.prices.retrieve = async (id) => copy(prices[id]);
  stripe.checkout.sessions.create = async (params) => {
    // Both plan types carry the purchase terms onto the Stripe page.
    if (params.metadata?.coachingOrderId) {
      assert.match(params.custom_text.submit.message, /no refunds/);
      assert.ok(
        params.expires_at > Date.now() / 1000 + 30 * 60 &&
          params.expires_at < Date.now() / 1000 + 40 * 60,
      );
    }
    const id = "cs_fixture_" + ++sequence,
      price = params.line_items[0].price;
    const session = {
      id,
      url: "https://checkout.stripe.com/c/pay/fixture",
      status: "open",
      payment_status: "unpaid",
      livemode: false,
      amount_total: prices[price]?.unit_amount ?? 25000,
      currency: "gbp",
      mode: params.mode,
      client_reference_id: params.client_reference_id,
      metadata: params.metadata,
      customer: "cus_fixture_" + sequence,
      subscription: null,
      payment_intent: null,
      line_items: {
        has_more: false,
        data: [{ price: { id: price }, quantity: 1 }],
      },
    };
    sessions.set(id, session);
    return copy(session);
  };
  stripe.checkout.sessions.retrieve = async (id) => {
    if (networkDown)
      throw Object.assign(new Error("private-provider-detail"), {
        type: "StripeAPIError",
      });
    return copy(sessions.get(id));
  };
  stripe.paymentIntents.retrieve = async (id) => copy(intents.get(id));
  stripe.subscriptions.retrieve = async (id) => copy(subscriptions.get(id));
  stripe.invoicePayments.list = async ({ invoice }) =>
    copy(payments.get(invoice));
  const notices = [];
  const app = await buildApp({
    db,
    config,
    stripe,
    sendMail: async () => {},
    sendNotice: async (email, subject, text) => {
      notices.push({ email, subject, text });
    },
  });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  async function client(verified = true) {
    const user = { id: randomUUID(), email: randomUUID() + "@example.test" };
    await db.query(
      "INSERT INTO users(id,email,name,password_hash,verified) VALUES($1,$2,'QA client','fixture-not-a-password',$3)",
      [user.id, user.email, verified],
    );
    const { token, digest } = await import("./security.mjs");
    const value = token(),
      csrf = token();
    await db.query(
      "INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')",
      [digest(value), user.id, csrf],
    );
    return {
      ...user,
      async request(
        url,
        method = "POST",
        body = {},
        extra = {},
        remoteAddress,
      ) {
        ip++;
        return app.inject({
          url,
          method,
          remoteAddress:
            remoteAddress ?? `127.1.${Math.floor(ip / 250)}.${(ip % 250) + 1}`,
          headers: {
            origin: config.origin,
            cookie: "jathleteb=" + value,
            "x-csrf-token": csrf,
            ...extra,
          },
          ...(method === "GET" ? {} : { payload: body }),
        });
      },
    };
  }
  const anon = async (url, method = "POST", body = {}) =>
    app.inject({
      url,
      method,
      headers: { origin: config.origin },
      ...(method === "GET" ? {} : { payload: body }),
    });
  const hook = async (
    object,
    type = "checkout.session.completed",
    changes = {},
  ) => {
    const event = {
      id: "evt_" + randomUUID(),
      type,
      livemode: false,
      data: { object },
      ...changes,
    };
    const payload = JSON.stringify(event);
    const signature = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: config.stripeWebhookSecret,
    });
    return {
      event,
      response: await app.inject({
        url: "/api/stripe/webhook",
        method: "POST",
        headers: {
          "content-type": "application/json",
          "stripe-signature": signature,
        },
        payload,
      }),
    };
  };
  async function checkout(who, plan = "twelve-week") {
    const response = await who.request("/api/coaching/checkout", "POST", {
      consent: true,
      plan,
    });
    assert.equal(response.statusCode, 200, response.body);
    const order = (
      await db.query(
        "SELECT * FROM coaching_orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1",
        [who.id],
      )
    ).rows[0];
    // Every coaching order records the purchase terms the customer accepted.
    assert.ok(order.consent_at);
    assert.match(order.consent_version, /^\d{4}-\d{2}-\d{2}$/);
    return order;
  }
  function providerPaid(order) {
    const session = sessions.get(order.session_id);
    session.status = "complete";
    session.payment_status = "paid";
    const intent = "pi_" + order.id;
    session.payment_intent = order.plan === "monthly" ? null : intent;
    intents.set(intent, {
      id: intent,
      status: "succeeded",
      livemode: false,
      currency: "gbp",
      amount_received: order.amount,
      customer: session.customer,
      latest_charge: {
        id: "ch_" + order.id,
        payment_intent: intent,
        paid: true,
        refunded: false,
        disputed: false,
        amount_refunded: 0,
      },
    });
    if (order.plan === "monthly") {
      const sub = "sub_" + order.id,
        invoice = "in_" + order.id;
      session.subscription = sub;
      subscriptions.set(sub, {
        id: sub,
        status: "active",
        pause_collection: null,
        livemode: false,
        customer: session.customer,
        metadata: { coachingOrderId: order.id },
        items: {
          has_more: false,
          data: [
            {
              quantity: 1,
              price: { id: order.price_id },
              current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400,
            },
          ],
        },
        latest_invoice: {
          id: invoice,
          status: "paid",
          livemode: false,
          amount_paid: 20000,
          amount_remaining: 0,
          currency: "gbp",
          customer: session.customer,
          parent: { subscription_details: { subscription: sub } },
          lines: {
            has_more: false,
            data: [
              {
                quantity: 1,
                pricing: {
                  type: "price_details",
                  price_details: { price: order.price_id },
                },
                period: {
                  start: Math.floor(Date.now() / 1000) - 60,
                  end: Math.floor(Date.now() / 1000) + 30 * 86400,
                },
              },
            ],
          },
        },
      });
      payments.set(invoice, {
        has_more: false,
        data: [
          {
            status: "paid",
            livemode: false,
            amount_paid: 20000,
            currency: "gbp",
            invoice,
            payment: { type: "payment_intent", payment_intent: intent },
          },
        ],
      });
    }
    return copy(session);
  }
  async function paidClient(plan = "twelve-week") {
    const who = await client(),
      order = await checkout(who, plan),
      object = providerPaid(order);
    const { response } = await hook(object);
    assert.equal(response.statusCode, 200, response.body);
    await app.purchaseConfirmations.run();
    const notice = notices.find((n) => n.text.includes(order.id));
    assert.ok(notice, "Paid coaching sends a purchase confirmation");
    assert.ok(notice.text.includes(plan === "monthly" ? "£200.00" : "£500.00"));
    assert.ok(
      notice.text.includes(
        "minus a £100 setup fee for building your personalised plan",
      ),
    );
    return { who, order, object };
  }
  function noLink(response) {
    assert.ok(!response.body.includes(destination));
  }
  await t.test(
    "failed delayed monthly payments retain billing identity without access, block duplicates and cancel on deletion",
    async () => {
      const { passwordHash } = await import("./security.mjs");
      const originalCancel = stripe.subscriptions.cancel;
      const cancelled = [];
      stripe.subscriptions.cancel = async (id) => {
        cancelled.push(id);
        const sub = subscriptions.get(id);
        sub.status = "canceled";
        return copy(sub);
      };
      stripe.billingPortal.sessions.create = async () => ({
        url: "https://billing.stripe.com/p/session/fixture",
      });
      try {
        for (const scenario of [
          "completed-first",
          "failure-first",
          "legacy-missing-references",
        ]) {
          const who = await client(),
            order = await checkout(who, "monthly"),
            object = providerPaid(order);
          object.payment_status = "unpaid";
          sessions.get(order.session_id).payment_status = "unpaid";
          if (scenario === "legacy-missing-references")
            await db.query(
              "UPDATE coaching_orders SET status='failed',subscription_id=NULL,customer_id=NULL WHERE id=$1",
              [order.id],
            );
          else {
            if (scenario === "completed-first")
              assert.equal((await hook(object)).response.statusCode, 200);
            assert.equal(
              (await hook(object, "checkout.session.async_payment_failed"))
                .response.statusCode,
              200,
            );
            const saved = (
              await db.query("SELECT * FROM coaching_orders WHERE id=$1", [
                order.id,
              ])
            ).rows[0];
            assert.equal(saved.status, "failed");
            assert.equal(saved.subscription_id, object.subscription);
            assert.equal(saved.customer_id, object.customer);
          }
          assert.equal(
            (await who.request("/api/coaching/whatsapp")).statusCode,
            403,
          );
          assert.equal(
            (
              await who.request("/api/checkins", "POST", {
                week: "2026-11-02",
                message: "This should not grant paid access.",
              })
            ).statusCode,
            403,
          );
          const before = sequence;
          assert.equal(
            (
              await who.request("/api/coaching/checkout", "POST", {
                consent: true,
                plan: "monthly",
              })
            ).statusCode,
            409,
          );
          assert.equal(sequence, before);
          assert.equal(
            (await who.request("/api/coaching/portal")).statusCode,
            200,
          );
          if (scenario === "legacy-missing-references") {
            await db.query(
              "UPDATE coaching_orders SET subscription_id=NULL,customer_id=NULL WHERE id=$1",
              [order.id],
            );
            networkDown = true;
            try {
              assert.equal(
                (
                  await who.request("/api/coaching/checkout", "POST", {
                    consent: true,
                    plan: "monthly",
                  })
                ).statusCode,
                503,
              );
              assert.equal(sequence, before);
            } finally {
              networkDown = false;
            }
          }
          await db.query("UPDATE users SET password_hash=$1 WHERE id=$2", [
            await passwordHash("Deletion sample password!"),
            who.id,
          ]);
          const erased = await who.request("/api/account", "DELETE", {
            password: "Deletion sample password!",
            confirmation: "DELETE",
          });
          assert.equal(erased.statusCode, 200, erased.body);
          assert.equal(
            subscriptions.get(object.subscription).status,
            "canceled",
          );
          assert.ok(cancelled.includes(object.subscription));
        }
      } finally {
        stripe.subscriptions.cancel = originalCancel;
      }
    },
  );
  await t.test(
    "coaching history is owner-scoped and billing portal uses only the saved customer",
    async () => {
      const { who, order, object } = await paidClient("monthly");
      const other = await client();
      const state = await who.request("/api/coaching", "GET");
      assert.equal(state.statusCode, 200);
      assert.equal(state.json().checkout, "test");
      assert.equal(state.json().orders.length, 1);
      assert.equal(state.json().orders[0].id, order.id);
      for (const secret of [
        "customer_id",
        "subscription_id",
        "session_id",
        "checkout_params",
        destination,
      ])
        assert.ok(!state.body.includes(secret));
      assert.equal(
        (await other.request("/api/coaching", "GET")).json().orders.length,
        0,
      );
      assert.equal(
        (await anon("/api/coaching", "GET")).json().orders.length,
        0,
      );
      let params;
      stripe.billingPortal.sessions.create = async (input) => {
        params = input;
        return { url: "https://billing.stripe.com/p/session/fixture" };
      };
      assert.equal(
        (await other.request("/api/coaching/portal")).statusCode,
        404,
      );
      assert.equal(
        (
          await who.request("/api/coaching/portal", "POST", {
            customer: "cus_other",
          })
        ).statusCode,
        400,
      );
      assert.equal(
        (
          await who.request(
            "/api/coaching/portal",
            "POST",
            {},
            { origin: "https://attacker.invalid" },
          )
        ).statusCode,
        403,
      );
      const opened = await who.request("/api/coaching/portal");
      assert.equal(opened.statusCode, 200, opened.body);
      assert.deepEqual(params, {
        customer: object.customer,
        return_url: config.origin + "/learn/account",
      });
      assert.equal((await anon("/api/coaching/portal")).statusCode, 401);
    },
  );
  await t.test(
    "existing recurring subscriptions cannot be purchased twice, including unpaid or revoked ones",
    async () => {
      const { who, object, order } = await paidClient("monthly");
      const sub = subscriptions.get(object.subscription),
        before = sequence;
      for (const status of [
        "active",
        "past_due",
        "unpaid",
        "paused",
        "trialing",
        "incomplete",
      ]) {
        sub.status = status;
        const response = await who.request("/api/coaching/checkout", "POST", {
          consent: true,
          plan: "monthly",
        });
        assert.equal(response.statusCode, 409, response.body);
        assert.equal(sequence, before);
      }
      sub.status = "active";
      sub.cancel_at_period_end = true;
      await db.query(
        "UPDATE coaching_orders SET status='refunded' WHERE id=$1",
        [order.id],
      );
      assert.equal(
        (
          await who.request("/api/coaching/checkout", "POST", {
            consent: true,
            plan: "monthly",
          })
        ).statusCode,
        409,
      );
      sub.status = "canceled";
      assert.equal(
        (
          await who.request("/api/coaching/checkout", "POST", {
            consent: true,
            plan: "monthly",
          })
        ).statusCode,
        200,
      );
      assert.equal(sequence, before + 1);
      const other = await client();
      assert.equal(
        (
          await other.request("/api/coaching/checkout", "POST", {
            consent: true,
            plan: "monthly",
          })
        ).statusCode,
        200,
      );
      const uncertain = await paidClient("monthly");
      subscriptions.delete(uncertain.object.subscription);
      const count = sequence;
      assert.equal(
        (
          await uncertain.who.request("/api/coaching/checkout", "POST", {
            consent: true,
            plan: "monthly",
          })
        ).statusCode,
        503,
      );
      assert.equal(sequence, count);
    },
  );
  await t.test(
    "check-ins require current separate coaching payment, not sample enrolment",
    async () => {
      const sample = await client();
      await sample.request("/api/courses/beginner/enrol", "POST", {});
      const body = {
        week: "2026-10-26",
        message: "My training week went very well.",
      };
      assert.equal(
        (await sample.request("/api/checkins", "POST", body)).statusCode,
        403,
      );
      for (const plan of ["twelve-week", "monthly"]) {
        const { who, object } = await paidClient(plan);
        const sent = await who.request("/api/checkins", "POST", body);
        assert.equal(sent.statusCode, 200, sent.body);
        assert.equal(
          (await who.request("/api/checkins", "POST", body)).statusCode,
          409,
        );
        // Provider-side revocation must work even before a webhook arrives.
        if (plan === "monthly")
          subscriptions.get(object.subscription).status = "past_due";
        else intents.get(object.payment_intent).latest_charge.refunded = true;
        const revoked = await who.request("/api/checkins", "POST", {
          ...body,
          week: "2026-11-02",
        });
        assert.equal(revoked.statusCode, 403, revoked.body);
      }
      const pending = await client();
      await checkout(pending);
      assert.equal(
        (await pending.request("/api/checkins", "POST", body)).statusCode,
        403,
      );
      const another = await client();
      assert.equal(
        (await another.request("/api/checkins", "POST", body)).statusCode,
        403,
      );
    },
  );
  await t.test(
    "anonymous, unverified, unpaid, free enrolments and forged client state cannot reveal the link",
    async () => {
      const who = await client(),
        unverified = await client(false);
      assert.equal((await anon("/api/coaching/whatsapp")).statusCode, 401);
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
      assert.equal(
        (await unverified.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
      await who.request("/api/courses/beginner/enrol", "POST", {});
      assert.equal(
        (await who.request("/api/coaching/whatsapp?checkout=success&paid=true"))
          .statusCode,
        403,
      );
      const forged = await who.request("/api/coaching/whatsapp", "POST", {
        paid: true,
        userId: who.id,
      });
      assert.equal(forged.statusCode, 400);
      noLink(forged);
      assert.equal(
        (await who.request("/api/coaching/whatsapp", "GET")).statusCode,
        404,
      );
    },
  );
  await t.test(
    "checkout uses only fixed server coaching Prices and verified accounts",
    async () => {
      const who = await client(),
        unverified = await client(false);
      assert.equal(
        (
          await unverified.request("/api/coaching/checkout", "POST", {
            consent: true,
            plan: "monthly",
          })
        ).statusCode,
        403,
      );
      // Coaching cannot be bought without accepting the purchase terms, and a
      // refused attempt leaves no order behind.
      const ordersBefore = (
        await db.query("SELECT count(*)::int AS n FROM coaching_orders")
      ).rows[0].n;
      for (const body of [
        { plan: "monthly" },
        { plan: "monthly", consent: "true" },
        { plan: "twelve-week", consent: 1 },
      ])
        assert.equal(
          (await who.request("/api/coaching/checkout", "POST", body))
            .statusCode,
          400,
        );
      assert.equal(
        (await db.query("SELECT count(*)::int AS n FROM coaching_orders"))
          .rows[0].n,
        ordersBefore,
      );
      assert.equal(
        (
          await who.request("/api/coaching/checkout", "POST", {
            consent: true,
            plan: "monthly",
            price_id: "price_Cheap",
            amount: 1,
          })
        ).statusCode,
        400,
      );
      const price = prices.price_CoachingMonthly;
      prices.price_CoachingMonthly = { ...price, unit_amount: 1 };
      try {
        assert.equal(
          (
            await who.request("/api/coaching/checkout", "POST", {
              consent: true,
              plan: "monthly",
            })
          ).statusCode,
          503,
        );
      } finally {
        prices.price_CoachingMonthly = price;
      }
      const first = await checkout(who);
      const second = await checkout(who);
      assert.equal(second.session_id, first.session_id);
    },
  );
  await t.test(
    "provider paid status alone, an unsigned webhook and an unpaid signed webhook do not unlock access",
    async () => {
      const who = await client(),
        order = await checkout(who),
        object = providerPaid(order);
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
      const forged = await anon("/api/stripe/webhook", "POST", {
        type: "checkout.session.completed",
        data: { object },
      });
      assert.equal(forged.statusCode, 400);
      assert.equal(
        (await hook({ ...object, payment_status: "unpaid" })).response
          .statusCode,
        200,
      );
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
    },
  );
  await t.test(
    "signed events must match the saved session, order, price amount, currency and environment",
    async () => {
      const who = await client(),
        order = await checkout(who),
        object = providerPaid(order);
      for (const change of [
        { id: "cs_other" },
        { client_reference_id: randomUUID() },
        { amount_total: 1 },
        { currency: "usd" },
        { mode: "subscription" },
        { livemode: true },
      ]) {
        const response = (await hook({ ...object, ...change })).response;
        assert.ok([400, 409].includes(response.statusCode), response.body);
        assert.equal(
          (await who.request("/api/coaching/whatsapp")).statusCode,
          403,
        );
      }
      assert.equal(
        (await hook(object, "checkout.session.completed", { livemode: true }))
          .response.statusCode,
        400,
      );
    },
  );
  await t.test(
    "only the payment owner gets a non-cacheable link after a signed paid event; replay does not extend access",
    async () => {
      const { who, order, object } = await paidClient(),
        other = await client();
      const first = (
        await db.query("SELECT confirmed_at FROM coaching_orders WHERE id=$1", [
          order.id,
        ])
      ).rows[0].confirmed_at;
      assert.equal((await hook(object)).response.statusCode, 200);
      assert.equal(
        String(
          (
            await db.query(
              "SELECT confirmed_at FROM coaching_orders WHERE id=$1",
              [order.id],
            )
          ).rows[0].confirmed_at,
        ),
        String(first),
      );
      const response = await who.request("/api/coaching/whatsapp");
      assert.equal(response.statusCode, 200, response.body);
      assert.equal(response.json().url, destination);
      assert.equal(response.headers["cache-control"], "private, no-store");
      assert.equal(response.headers["referrer-policy"], "no-referrer");
      assert.match(response.headers.vary, /Cookie/);
      const denied = await other.request("/api/coaching/whatsapp");
      assert.equal(denied.statusCode, 403);
      noLink(denied);
      assert.equal(
        (
          await who.request(
            "/api/coaching/whatsapp",
            "POST",
            {},
            { "x-csrf-token": "forged" },
          )
        ).statusCode,
        403,
      );
      assert.equal(
        (
          await who.request(
            "/api/coaching/whatsapp",
            "POST",
            {},
            { origin: "https://attacker.invalid" },
          )
        ).statusCode,
        403,
      );
    },
  );
  await t.test(
    "provider outage, wrong product, incomplete payment, refunds and expired 12-week access fail closed",
    async () => {
      const { who, order } = await paidClient();
      networkDown = true;
      try {
        const response = await who.request("/api/coaching/whatsapp");
        assert.equal(response.statusCode, 503);
        noLink(response);
        assert.ok(!response.body.includes("private-provider-detail"));
      } finally {
        networkDown = false;
      }
      const session = sessions.get(order.session_id);
      session.line_items.data[0].price.id = "price_Course";
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
      session.line_items.data[0].price.id = order.price_id;
      const intent = intents.get("pi_" + order.id);
      intent.status = "processing";
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
      intent.status = "succeeded";
      intent.latest_charge.amount_refunded = 1;
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
      intent.latest_charge.amount_refunded = 0;
      await db.query(
        "UPDATE coaching_orders SET confirmed_at=now()-interval '85 days' WHERE id=$1",
        [order.id],
      );
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
    },
  );
  await t.test(
    "refund or dispute before payment confirmation cannot be undone by late paid events",
    async () => {
      for (const type of ["charge.refunded", "charge.dispute.created"]) {
        const who = await client(),
          order = await checkout(who),
          object = providerPaid(order);
        assert.equal(
          (
            await hook(
              {
                payment_intent: object.payment_intent,
                amount_refunded: 1,
                refunded: false,
              },
              type,
            )
          ).response.statusCode,
          200,
        );
        assert.equal((await hook(object)).response.statusCode, 200);
        assert.equal(
          (await who.request("/api/coaching/whatsapp")).statusCode,
          403,
        );
      }
    },
  );
  await t.test(
    "refund after reveal revokes future retrieval and a paid replay cannot restore it",
    async () => {
      const { who, object } = await paidClient();
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        200,
      );
      await hook(
        {
          payment_intent: object.payment_intent,
          amount_refunded: 50000,
          refunded: true,
        },
        "charge.refunded",
      );
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
      await hook(object);
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
    },
  );
  await t.test(
    "monthly access requires a real current paid invoice and successful unrefunded payment",
    async () => {
      const { who, order } = await paidClient("monthly");
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        200,
      );
      const subscription = subscriptions.get("sub_" + order.id),
        invoice = subscription.latest_invoice;
      for (const state of [
        "trialing",
        "past_due",
        "unpaid",
        "canceled",
        "paused",
      ]) {
        subscription.status = state;
        assert.equal(
          (await who.request("/api/coaching/whatsapp")).statusCode,
          403,
        );
      }
      subscription.status = "active";
      invoice.status = "open";
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
      invoice.status = "paid";
      invoice.amount_paid = 0;
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
      invoice.amount_paid = 20000;
      const invoicePayments = payments.get(invoice.id);
      invoicePayments.data[0].payment.type = "payment_record";
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
      invoicePayments.data[0].payment.type = "payment_intent";
      intents.get("pi_" + order.id).latest_charge.disputed = true;
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
      intents.get("pi_" + order.id).latest_charge.disputed = false;
      subscription.items.data[0].current_period_end =
        Math.floor(Date.now() / 1000) - 1;
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
    },
  );
  await t.test(
    "subscription cancellation before confirmation cannot later be activated",
    async () => {
      const who = await client(),
        order = await checkout(who, "monthly"),
        object = providerPaid(order);
      await hook(
        { id: object.subscription, metadata: { coachingOrderId: order.id } },
        "customer.subscription.deleted",
      );
      await hook(object);
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
    },
  );
  await t.test(
    "a monthly renewal requires its own successful current invoice payment",
    async () => {
      const { who, order } = await paidClient("monthly");
      const sub = subscriptions.get("sub_" + order.id);
      const invoice = copy(sub.latest_invoice);
      invoice.id += "renewal";
      invoice.lines.data[0].period.end += 30 * 86400;
      sub.items.data[0].current_period_end = invoice.lines.data[0].period.end;
      sub.latest_invoice = invoice;
      const payment = copy(payments.get("in_" + order.id));
      payment.data[0].invoice = invoice.id;
      payment.data[0].payment.payment_intent = "pi_renewal_" + order.id;
      payments.set(invoice.id, payment);
      const intent = copy(intents.get("pi_" + order.id));
      intent.id = "pi_renewal_" + order.id;
      intent.latest_charge.payment_intent = intent.id;
      intent.status = "processing";
      intents.set(intent.id, intent);
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
      intent.status = "succeeded";
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        200,
      );
      await hook(
        { payment_intent: intent.id, amount_refunded: 1, refunded: false },
        "charge.refunded",
      );
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
    },
  );
  await t.test(
    "stale subscription invoices and revocation during provider reads never release the link",
    async () => {
      const { who, order } = await paidClient("monthly");
      const sub = subscriptions.get("sub_" + order.id),
        line = sub.latest_invoice.lines.data[0];
      line.period.end -= 86400;
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
      line.period.end += 86400;
      const original = stripe.paymentIntents.retrieve;
      stripe.paymentIntents.retrieve = async (id) => {
        await db.query(
          "UPDATE coaching_orders SET status='revoked' WHERE id=$1",
          [order.id],
        );
        return original(id);
      };
      try {
        assert.equal(
          (await who.request("/api/coaching/whatsapp")).statusCode,
          403,
        );
      } finally {
        stripe.paymentIntents.retrieve = original;
      }
    },
  );
  await t.test(
    "an expired signature or edited webhook body is rejected",
    async () => {
      const { who, order } = await (async () => {
        const who = await client();
        return { who, order: await checkout(who) };
      })();
      const event = {
        id: "evt_" + randomUUID(),
        type: "checkout.session.completed",
        livemode: false,
        data: { object: providerPaid(order) },
      };
      const payload = JSON.stringify(event);
      for (const [body, timestamp] of [
        [payload, Math.floor(Date.now() / 1000) - 600],
        [payload + " ", Math.floor(Date.now() / 1000)],
      ]) {
        const signature = stripe.webhooks.generateTestHeaderString({
          payload,
          secret: config.stripeWebhookSecret,
          timestamp,
        });
        const response = await app.inject({
          url: "/api/stripe/webhook",
          method: "POST",
          headers: {
            "content-type": "application/json",
            "stripe-signature": signature,
          },
          payload: body,
        });
        assert.equal(response.statusCode, 400);
        noLink(response);
      }
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
    },
  );
  await t.test(
    "missing private configuration remains locked even for an otherwise paid customer",
    async () => {
      const { who } = await paidClient();
      const original = config.coachingWhatsappUrl;
      config.coachingWhatsappUrl = "";
      try {
        const response = await who.request("/api/coaching/whatsapp");
        assert.equal(response.statusCode, 503);
        noLink(response);
      } finally {
        config.coachingWhatsappUrl = original;
      }
    },
  );
  await t.test(
    "an ordinary paid course never grants WhatsApp support",
    async () => {
      const who = await client(),
        courseId = randomUUID();
      await db.query(
        "INSERT INTO courses(id,title,level,description,image,published,sample,price_id,coaching) VALUES($1,'Paid course','beginner','A course, not personalised coaching','/images/athlete.webp',true,false,'price_Course',true)",
        [courseId],
      );
      assert.equal(
        (
          await who.request("/api/checkout", "POST", {
            consent: true,
            courseId,
          })
        ).statusCode,
        200,
      );
      const order = (
        await db.query("SELECT * FROM orders WHERE user_id=$1", [who.id])
      ).rows[0];
      const session = sessions.get(order.session_id);
      session.payment_status = "paid";
      session.payment_intent = "pi_course_" + order.id;
      await hook(session);
      assert.equal(
        (await who.request("/api/courses/" + courseId, "GET")).statusCode,
        200,
      );
      assert.equal(
        (await who.request("/api/coaching/whatsapp")).statusCode,
        403,
      );
    },
  );
  await t.test("link retrieval is rate limited", async () => {
    const who = await client();
    let limited = false;
    for (let i = 0; i < 14; i++) {
      const response = await who.request(
        "/api/coaching/whatsapp",
        "POST",
        {},
        {},
        "127.9.9.9",
      );
      if (response.statusCode === 429) limited = true;
      noLink(response);
    }
    assert.equal(limited, true);
  });
  await t.test(
    "session revocation during payment verification blocks the final release",
    async () => {
      const { who } = await paidClient();
      const original = stripe.paymentIntents.retrieve;
      stripe.paymentIntents.retrieve = async (id) => {
        await db.query("DELETE FROM sessions WHERE user_id=$1", [who.id]);
        return original(id);
      };
      try {
        const response = await who.request("/api/coaching/whatsapp");
        assert.equal(response.statusCode, 403);
        noLink(response);
      } finally {
        stripe.paymentIntents.retrieve = original;
      }
    },
  );
});
