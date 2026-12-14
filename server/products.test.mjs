import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Stripe from "stripe";
import { openTestDatabase } from "./test-support/database.mjs";
import { buildApp } from "./app.mjs";
import { digest } from "./security.mjs";
import { CONSENT_VERSION, noticeFor, purchaseNotices } from "./consent.mjs";
import { planPdf } from "./plan-pdf.mjs";

test("per-product refund terms are versioned without rewriting earlier orders", () => {
  assert.ok(CONSENT_VERSION >= "2026-12-09");
  // Orders placed under the earlier wording still resolve to exactly it.
  assert.match(noticeFor("2026-11-12", "course"), /change of mind/);
  assert.throws(() => noticeFor("2026-11-12", "routine"));
  assert.match(purchaseNotices.programme, /no refunds after that/);
  assert.match(purchaseNotices.programme, /wrong level.*free of charge/);
  assert.match(purchaseNotices.routine, /once you download it/);
  assert.match(
    purchaseNotices.customised,
    /once your plan PDF has been downloaded/,
  );
  for (const kind of [
    "course",
    "programme",
    "routine",
    "customised",
    "coaching",
  ])
    assert.match(
      noticeFor("2026-12-09", kind),
      /statutory rights are not affected/,
    );
});

test("plan PDFs are valid, paginated and keep WinAnsi punctuation", () => {
  const pdf = planPdf({
    title: "Plan",
    subtitle: "Prepared by Josh",
    body: Array.from(
      { length: 90 },
      (_, i) => `Day ${i}: 8–10 sets × 7 reps (rest) \\ “Josh’s” ✓`,
    ).join("\n"),
  }).toString("latin1");
  assert.match(pdf, /^%PDF-1\.4/);
  assert.match(pdf, /\/Count 2 >>/);
  assert.match(pdf, /%%EOF\n$/);
  // En dash, ×, curly quotes map to WinAnsi bytes; parentheses and backslashes are escaped.
  assert.ok(
    pdf.includes(
      "8\x9610 sets \xD7 7 reps \\(rest\\) \\\\ \x93Josh\x92s\x94 ?",
    ),
  );
  const xref = Number(/startxref\n(\d+)/.exec(pdf)[1]);
  assert.equal(pdf.slice(xref, xref + 4), "xref");
});

test("weekly PDFs, 12-week programmes and £50 plans sell with their own terms and delivery rules", async (t) => {
  const directory = await mkdtemp(
    path.join(os.tmpdir(), "jathleteb-products-"),
  );
  const db = await openTestDatabase();
  const stripe = new Stripe("sk_test_local_fixture");
  let lastCheckout,
    sessions = 0;
  stripe.checkout.sessions.create = async (params) => {
    lastCheckout = params;
    return {
      id: `cs_product_${++sessions}`,
      status: "open",
      url: "https://checkout.stripe.com/c/pay/fixture",
    };
  };
  stripe.checkout.sessions.retrieve = async (id) => ({
    id,
    status: "open",
    url: "https://checkout.stripe.com/c/pay/fixture",
  });
  const notices = [];
  const coursePriceIds = {
    programme: "price_TestProgramme",
    routine: "price_TestRoutine",
    customised: "price_TestCustom",
  };
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: false,
    mediaDirectory: directory,
    stripeWebhookSecret: "whsec_local_fixture",
    coursePriceIds,
  };
  const app = await buildApp({
    db,
    config,
    stripe,
    sendNotice: async (email, subject, text) =>
      notices.push({ email, subject, text }),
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
    const call = (url, method = "GET", payload) =>
      app.inject({
        url,
        method,
        payload,
        remoteAddress: `127.0.2.${++ip}`,
        headers: {
          origin: config.origin,
          cookie: `jathleteb=${token}`,
          "x-csrf-token": "fixture",
        },
      });
    return { id, call };
  }
  let events = 0;
  const webhook = async (type, object) => {
    const payload = JSON.stringify({
      livemode: false,
      id: `evt_product_${++events}`,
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
    await app.purchaseConfirmations.run();
  };
  // Buys a product and confirms it with a signed webhook.
  async function buy(user, courseId) {
    const checkout = await user.call("/api/checkout", "POST", {
      courseId,
      consent: true,
    });
    assert.equal(checkout.statusCode, 200, checkout.body);
    const order = (
      await db.query(
        "SELECT * FROM orders WHERE user_id=$1 AND course_id=$2 AND status='pending'",
        [user.id, courseId],
      )
    ).rows[0];
    const intent = `pi_${order.id.replaceAll("-", "")}`;
    await webhook("checkout.session.completed", {
      id: order.session_id,
      metadata: { orderId: order.id },
      mode: "payment",
      client_reference_id: order.id,
      livemode: false,
      payment_status: "paid",
      amount_total: 5000,
      currency: "gbp",
      payment_intent: intent,
    });
    return { ...order, intent };
  }
  const buyer = await actor(),
    other = await actor(),
    coach = await actor("coach");
  // The new products are unpublished, unpriced, paid-only drafts.
  const drafts = (
    await db.query(
      "SELECT id,product,published,sample,price_id FROM courses WHERE product IN ('routine','customised') ORDER BY id",
    )
  ).rows;
  assert.deepEqual(
    drafts.map((d) => [d.id, d.product, d.published, d.sample, d.price_id]),
    [
      ["customised-plan", "customised", false, false, null],
      ["routine-advanced", "routine", false, false, null],
      ["routine-beginner", "routine", false, false, null],
      ["routine-intermediate", "routine", false, false, null],
    ],
  );
  await assert.rejects(
    db.query("UPDATE courses SET sample=true WHERE id='routine-beginner'"),
  );
  for (const [id, price] of [
    ["routine-beginner", "price_Routine"],
    ["customised-plan", "price_Custom"],
    ["beginner-3-day-bodyweight", "price_Programme"],
  ])
    await db.query(
      "UPDATE courses SET published=true,price_id=$2 WHERE id=$1",
      [id, price],
    );

  // £25 routine: its own wording on Stripe, the order and the confirmation email.
  const routine = await buy(buyer, "routine-beginner");
  // The environment test Price is used instead of the stored live Price.
  assert.equal(lastCheckout.line_items[0].price, coursePriceIds.routine);
  assert.notEqual(lastCheckout.line_items[0].price, "price_Routine");
  assert.equal(
    lastCheckout.custom_text.submit.message,
    purchaseNotices.routine,
  );
  assert.equal(
    (
      await db.query(
        "SELECT consent_kind,consent_version FROM orders WHERE id=$1",
        [routine.id],
      )
    ).rows[0].consent_kind,
    "routine",
  );
  assert.ok(notices.some((n) => n.text.includes(purchaseNotices.routine)));
  // The first download of its PDF is recorded once; the coach's is not.
  const pdfId = randomUUID();

  await db.query(
    "INSERT INTO media(id,filename,original_name,mime,size) VALUES($1,$1,'routine.pdf','application/pdf',16)",
    [pdfId],
  );
  await db.query(
    "INSERT INTO lessons(id,course_id,title,position,body,resource_id) VALUES('routine-pdf','routine-beginner','Your routine',0,'Download it.',$1)",
    [pdfId],
  );
  const opened = () =>
    db
      .query(
        "SELECT first_opened_at FROM enrolments WHERE user_id=$1 AND course_id=$2",
        [buyer.id, "routine-beginner"],
      )
      .then((r) => r.rows[0].first_opened_at);
  assert.equal(await opened(), null);
  assert.equal((await buyer.call(`/api/media/${pdfId}`)).statusCode, 404);
  assert.equal(await opened(), null);
  await writeFile(path.join(directory, pdfId), Buffer.from("%PDF-1.4 fixture"));
  assert.equal(
    (await buyer.call(`/api/media/${pdfId}`, "HEAD")).statusCode,
    200,
  );
  assert.equal(await opened(), null);
  assert.equal((await coach.call(`/api/media/${pdfId}`)).statusCode, 200);
  assert.equal(await opened(), null);
  assert.equal((await other.call(`/api/media/${pdfId}`)).statusCode, 403);
  assert.equal((await buyer.call(`/api/media/${pdfId}`)).statusCode, 200);
  const first = await opened();
  assert.ok(first);
  await buyer.call(`/api/media/${pdfId}`);
  assert.equal((await opened()).getTime(), first.getTime());

  // £250 programme: opened when the sessions are first returned.
  const programme = await buy(buyer, "beginner-3-day-bodyweight");
  assert.equal(lastCheckout.line_items[0].price, coursePriceIds.programme);
  assert.notEqual(lastCheckout.line_items[0].price, "price_Programme");
  assert.equal(
    lastCheckout.custom_text.submit.message,
    purchaseNotices.programme,
  );
  const programmeOpened = () =>
    db
      .query(
        "SELECT first_opened_at FROM enrolments WHERE user_id=$1 AND course_id='beginner-3-day-bodyweight'",
        [buyer.id],
      )
      .then((r) => r.rows[0].first_opened_at);
  // A HEAD probe is not an open.
  assert.equal(
    (await buyer.call("/api/courses/beginner-3-day-bodyweight", "HEAD"))
      .statusCode,
    200,
  );
  assert.equal(await programmeOpened(), null);
  assert.equal(
    (await buyer.call("/api/courses/beginner-3-day-bodyweight")).statusCode,
    200,
  );
  assert.ok(
    (
      await db.query(
        "SELECT first_opened_at FROM enrolments WHERE user_id=$1 AND course_id='beginner-3-day-bodyweight'",
        [buyer.id],
      )
    ).rows[0].first_opened_at,
  );
  assert.equal(
    (await coach.call("/api/admin"))
      .json()
      .orders.find((o) => o.course_id === "beginner-3-day-bodyweight").product,
    "programme",
  );
  // A refund and repurchase starts a new refund window.
  await webhook("charge.refunded", {
    refunded: true,
    payment_intent: programme.intent,
  });
  await buy(buyer, "beginner-3-day-bodyweight");
  assert.equal(await programmeOpened(), null);
  await buyer.call("/api/courses/beginner-3-day-bodyweight");
  assert.ok(await programmeOpened());

  // £50 customised plan: one paid order delivers exactly one plan.
  const intake = {
    goal: "strength",
    experience: "Two years",
    days: 4,
    pullups: 12,
    dips: 20,
    pushups: 30,
    muscleups: 1,
    weighted: false,
    injury: false,
    needsDiscussion: false,
    age: "18+",
    aiConsent: false,
    offer: "customised",
  };
  async function approvedDraft(user) {
    const intakeId = (
      await user.call("/api/training-intakes", "POST", intake)
    ).json().id;
    const draft = (
      await coach.call("/api/admin/plan-reviews", "POST", {
        intakeId,
        level: "intermediate",
      })
    ).json().id;
    const root = `/api/admin/plan-reviews/${draft}`;
    assert.equal(
      (
        await coach.call(root, "PUT", {
          revision: 1,
          body: "Monday: pull-ups 8 × 7 – Josh’s plan",
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (await coach.call(`${root}/approve`, "POST", { revision: 2 })).statusCode,
      200,
    );
    return { intakeId, draft, root };
  }
  const unpaid = await approvedDraft(buyer);
  const refused = await coach.call(`${unpaid.root}/send`, "POST", {
    revision: 2,
  });
  assert.equal(refused.statusCode, 409);
  assert.match(
    refused.json().error ?? refused.body,
    /£50 customised plan payment/,
  );
  // The customer cannot download an unsent plan.
  assert.equal(
    (await buyer.call(`/api/training-intakes/${unpaid.intakeId}/plan.pdf`))
      .statusCode,
    404,
  );
  const custom = await buy(buyer, "customised-plan");
  assert.equal(lastCheckout.line_items[0].price, coursePriceIds.customised);
  assert.notEqual(lastCheckout.line_items[0].price, "price_Custom");
  assert.equal(
    lastCheckout.custom_text.submit.message,
    purchaseNotices.customised,
  );
  // A second purchase waits until the first one has been used.
  assert.equal(
    (
      await buyer.call("/api/checkout", "POST", {
        courseId: "customised-plan",
        consent: true,
      })
    ).statusCode,
    409,
  );
  assert.equal(
    (await coach.call(`${unpaid.root}/send`, "POST", { revision: 2 }))
      .statusCode,
    200,
  );
  assert.equal(
    (
      await db.query("SELECT order_id FROM plan_reviews WHERE id=$1", [
        unpaid.draft,
      ])
    ).rows[0].order_id,
    custom.id,
  );
  // A customised plan is delivered once; it does not get follow-on versions.
  assert.equal(
    (await coach.call(`${unpaid.root}/revise`, "POST", { revision: 2 }))
      .statusCode,
    409,
  );
  // The same payment cannot deliver a second plan.
  const second = await approvedDraft(buyer);
  assert.equal(
    (await coach.call(`${second.root}/send`, "POST", { revision: 2 }))
      .statusCode,
    409,
  );
  // Only the owner downloads the delivered plan, and the first download is recorded.
  assert.equal(
    (await other.call(`/api/training-intakes/${unpaid.intakeId}/plan.pdf`))
      .statusCode,
    404,
  );
  await buyer.call(`/api/training-intakes/${unpaid.intakeId}/plan.pdf`, "HEAD");
  assert.equal(
    (await buyer.call("/api/training-intakes"))
      .json()
      .intakes.find((i) => i.id === unpaid.intakeId).downloaded_at,
    null,
  );
  const pdf = await buyer.call(
    `/api/training-intakes/${unpaid.intakeId}/plan.pdf`,
  );
  assert.equal(pdf.statusCode, 200);
  assert.equal(pdf.headers["content-type"], "application/pdf");
  assert.equal(pdf.headers["cache-control"], "private, no-store");
  assert.ok(
    pdf.rawPayload.subarray(0, 8).toString("latin1").startsWith("%PDF-1.4"),
  );
  assert.ok(
    (await buyer.call("/api/training-intakes"))
      .json()
      .intakes.find((i) => i.id === unpaid.intakeId).downloaded_at,
  );
  assert.ok(
    (await coach.call("/api/admin"))
      .json()
      .orders.find((o) => o.id === custom.id).plan_downloaded_at,
  );
  // Both candidate refund events for the £50 plan are kept as evidence, since
  // Josh has not said which one ends the refund right.
  const order = (await coach.call("/api/admin"))
    .json()
    .orders.find((o) => o.id === custom.id);
  assert.ok(order.plan_sent_at);
  assert.ok(new Date(order.plan_sent_at) <= new Date(order.plan_downloaded_at));
  // The £50 plan is one training week to repeat (plan-builder answer 7).
  assert.match(
    pdf.rawPayload.toString("latin1"),
    /One training week: repeat it each week\./,
  );
  // Once used, another plan can be bought; a refunded order delivers nothing.
  const customisedCard = async () =>
    (await buyer.call("/api/courses"))
      .json()
      .courses.find((c) => c.id === "customised-plan").enrolled;
  assert.equal(await customisedCard(), false);
  const again = await buy(buyer, "customised-plan");
  assert.equal(await customisedCard(), true);
  await webhook("charge.refunded", {
    refunded: true,
    payment_intent: again.intent,
  });
  assert.equal(
    (await coach.call(`${second.root}/send`, "POST", { revision: 2 }))
      .statusCode,
    409,
  );
  // Paid products cannot be turned into free samples from Coach Studio.
  const course = (
    await db.query("SELECT * FROM courses WHERE id='customised-plan'")
  ).rows[0];
  assert.equal(
    (
      await coach.call("/api/admin/courses/customised-plan", "PUT", {
        title: course.title,
        level: "any",
        description: course.description,
        image: course.image,
        sample: true,
        coaching: false,
        published: true,
        price_id: "price_Custom",
      })
    ).statusCode,
    400,
  );
  // Publishing stays blocked while Josh's refund triggers are open questions.
  for (const [id, product] of [
    ["customised-plan", "customised"],
    ["beginner-3-day-bodyweight", "programme"],
  ]) {
    const row = (await db.query("SELECT * FROM courses WHERE id=$1", [id]))
      .rows[0];
    assert.equal(row.product, product);
    const res = await coach.call(`/api/admin/courses/${id}`, "PUT", {
      title: row.title,
      level: row.level,
      description: row.description,
      image: row.image,
      sample: false,
      coaching: false,
      published: true,
      price_id: "price_Custom",
    });
    assert.equal(res.statusCode, 409);
    assert.match(res.json().error, /Josh has not yet confirmed/);
  }
  // A missing test-mode variable makes the product unavailable, without
  // charging or revealing the stored live Price.
  for (const [product, courseId, storedPrice] of [
    ["programme", "beginner-3-day-bodyweight", "price_Programme"],
    ["routine", "routine-beginner", "price_Routine"],
    ["customised", "customised-plan", "price_Custom"],
  ]) {
    const configured = coursePriceIds[product];
    delete coursePriceIds[product];
    const before = lastCheckout;
    const response = await other.call("/api/checkout", "POST", {
      courseId,
      consent: true,
    });
    assert.equal(response.statusCode, 409, response.body);
    assert.match(response.json().error, /not available for purchase yet/);
    assert.equal(lastCheckout, before, "Stripe is not called without a Price");
    assert.doesNotMatch(response.body, new RegExp(storedPrice));
    coursePriceIds[product] = configured;
  }
  // Test mode can publish a product with only an environment Price, and it
  // stays listed and purchasable without exposing any Price ID.
  const routineRow = (
    await db.query("SELECT * FROM courses WHERE id='routine-intermediate'")
  ).rows[0];
  assert.equal(routineRow.price_id, null);
  const published = await coach.call(
    "/api/admin/courses/routine-intermediate",
    "PUT",
    {
      title: routineRow.title,
      level: routineRow.level,
      description: routineRow.description,
      image: routineRow.image,
      sample: false,
      coaching: false,
      published: true,
      price_id: null,
    },
  );
  assert.equal(published.statusCode, 200, published.body);
  assert.equal(
    (
      await db.query(
        "SELECT price_id FROM courses WHERE id='routine-intermediate'",
      )
    ).rows[0].price_id,
    null,
  );
  const envBuyer = await actor();
  const listed = (await envBuyer.call("/api/courses")).json().courses;
  assert.ok(listed.some((c) => c.id === "routine-intermediate"));
  assert.equal(
    listed.some((c) => "price_id" in c),
    false,
  );
  const envCheckout = await envBuyer.call("/api/checkout", "POST", {
    courseId: "routine-intermediate",
    consent: true,
  });
  assert.equal(envCheckout.statusCode, 200, envCheckout.body);
  assert.equal(lastCheckout.line_items[0].price, coursePriceIds.routine);
  // Live mode still uses the Price stored on the course row.
  config.stripeKey = "sk_live_fixture";
  const liveBuyer = await actor();
  const liveCheckout = await liveBuyer.call("/api/checkout", "POST", {
    courseId: "beginner-3-day-bodyweight",
    consent: true,
  });
  assert.equal(liveCheckout.statusCode, 200, liveCheckout.body);
  assert.equal(lastCheckout.line_items[0].price, "price_Programme");
});
