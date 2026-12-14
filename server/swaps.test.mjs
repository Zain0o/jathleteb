import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Stripe from "stripe";
import { openTestDatabase } from "./test-support/database.mjs";
import { buildApp } from "./app.mjs";
import { digest } from "./security.mjs";

const FROM = "beginner-3-day-bodyweight",
  TO = "intermediate-3-day-bodyweight";

test("Josh's free level swap moves a paid 12-week programme and still follows the original payment", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-swap-"));
  const db = await openTestDatabase();
  const stripe = new Stripe("sk_test_local_fixture");
  let sessions = 0;
  stripe.checkout.sessions.create = async () => ({
    id: `cs_swap_${++sessions}`,
    status: "open",
    url: "https://checkout.stripe.com/c/pay/fixture",
  });
  stripe.checkout.sessions.retrieve = async (id) => ({
    id,
    status: "open",
    url: "https://checkout.stripe.com/c/pay/fixture",
  });
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: false,
    mediaDirectory: directory,
    stripeWebhookSecret: "whsec_local_fixture",
    coursePriceIds: { programme: "price_TestProgramme" },
  };
  const app = await buildApp({
    db,
    config,
    stripe,
    sendNotice: async () => {},
  });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  let ip = 0;
  async function actor(role = "student") {
    const id = randomUUID(),
      token = randomUUID();
    await db.query(
      "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,'Fixture buyer','unused',$3,true)",
      [id, `${id}@example.test`, role],
    );
    await db.query(
      "INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES($1,$2,'fixture',now()+interval '1 day')",
      [digest(token), id],
    );
    return {
      id,
      call: (url, method = "GET", payload) =>
        app.inject({
          url,
          method,
          payload,
          remoteAddress: `127.0.3.${++ip}`,
          headers: {
            origin: config.origin,
            cookie: `jathleteb=${token}`,
            "x-csrf-token": "fixture",
          },
        }),
    };
  }
  let events = 0;
  const webhook = async (type, object) => {
    const payload = JSON.stringify({
      livemode: false,
      id: `evt_swap_${++events}`,
      type,
      data: { object },
    });
    const response = await app.inject({
      url: "/api/stripe/webhook",
      method: "POST",
      payload,
      headers: {
        "content-type": "application/json",
        "stripe-signature": stripe.webhooks.generateTestHeaderString({
          payload,
          secret: config.stripeWebhookSecret,
        }),
      },
    });
    assert.equal(response.statusCode, 200, response.body);
  };
  const buyer = await actor(),
    stranger = await actor(),
    coach = await actor("coach");
  for (const id of [FROM, TO])
    await db.query(
      "UPDATE courses SET published=true,price_id='price_Programme' WHERE id=$1",
      [id],
    );
  const checkout = await buyer.call("/api/checkout", "POST", {
    courseId: FROM,
    consent: true,
  });
  assert.equal(checkout.statusCode, 200, checkout.body);
  const order = (
    await db.query("SELECT * FROM orders WHERE user_id=$1", [buyer.id])
  ).rows[0];
  const intent = "pi_swap_fixture";
  await webhook("checkout.session.completed", {
    id: order.session_id,
    metadata: { orderId: order.id },
    mode: "payment",
    client_reference_id: order.id,
    livemode: false,
    payment_status: "paid",
    amount_total: 25000,
    currency: "gbp",
    payment_intent: intent,
  });
  const swap = (who, body) =>
    who.call("/api/admin/programme-swaps", "POST", {
      userId: buyer.id,
      fromCourseId: FROM,
      toCourseId: TO,
      ...body,
    });
  const access = async (course) =>
    (await buyer.call(`/api/courses/${course}`)).statusCode;
  assert.equal(await access(FROM), 200);
  assert.equal(await access(TO), 403);
  // Only Josh can swap; a customer cannot move themselves.
  assert.equal((await swap(buyer)).statusCode, 403);
  assert.equal((await swap(stranger)).statusCode, 403);
  // Unpublished, wrong-product and unchanged targets are refused.
  assert.equal(
    (await swap(coach, { toCourseId: "customised-plan" })).statusCode,
    400,
  );
  assert.equal((await swap(coach, { toCourseId: FROM })).statusCode, 400);
  assert.equal(
    (await swap(coach, { toCourseId: "advanced-5-day-weighted" })).statusCode,
    400,
    "unpublished",
  );
  // A customer with no paid programme cannot be swapped.
  assert.equal((await swap(coach, { userId: stranger.id })).statusCode, 404);
  const first = await swap(coach);
  assert.equal(first.statusCode, 200, first.body);
  // Access moves to the right level at no cost; no new order is created.
  assert.equal(await access(TO), 200);
  assert.equal(await access(FROM), 403);
  assert.equal(
    (await db.query("SELECT count(*)::int AS n FROM orders")).rows[0].n,
    1,
  );
  assert.deepEqual(
    (
      await db.query(
        "SELECT from_course,to_course,coach_id FROM programme_swaps WHERE user_id=$1",
        [buyer.id],
      )
    ).rows,
    [{ from_course: FROM, to_course: TO, coach_id: coach.id }],
  );
  // The coach sees the current programme for that purchase.
  const listed = (await coach.call("/api/admin"))
    .json()
    .orders.find((o) => o.id === order.id);
  assert.equal(listed.current_course_id, TO);
  // A swapped programme cannot be swapped by someone who no longer holds it.
  assert.equal((await swap(coach)).statusCode, 404);
  // A refund of the original payment revokes the swapped enrolment too.
  await webhook("charge.refunded", { refunded: true, payment_intent: intent });
  assert.equal(await access(TO), 403);
  assert.equal(await access(FROM), 403);
  assert.equal(
    (await swap(coach, { fromCourseId: TO, toCourseId: FROM })).statusCode,
    404,
  );
  // Resuming the swapped enrolment needs a paid order, which a refund removed.
  assert.equal(
    (
      await coach.call("/api/admin/enrolments", "PATCH", {
        userId: buyer.id,
        courseId: TO,
        active: true,
      })
    ).statusCode,
    409,
  );
});
