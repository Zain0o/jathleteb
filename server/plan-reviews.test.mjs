import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openTestDatabase } from "./test-support/database.mjs";
import { buildApp } from "./app.mjs";
import { digest } from "./security.mjs";
import {
  placementFor,
  intakeSchema,
  weightedMinimums,
  splitFor,
} from "./training-policy.mjs";
const answers = {
  goal: "endurance",
  experience: "One year of training",
  days: 3,
  pullups: 12,
  dips: 20,
  pushups: 25,
  muscleups: 2,
  weighted: false,
  injury: false,
  needsDiscussion: false,
  age: "18+",
  aiConsent: false,
  offer: "coaching",
};
test("placement respects thresholds, lower ties and Josh's muscle-up ranges", () => {
  assert.equal(placementFor(answers).level, "intermediate");
  assert.equal(
    placementFor({
      ...answers,
      pullups: 21,
      dips: 31,
      pushups: 51,
      muscleups: 6,
    }).level,
    "advanced",
  );
  assert.equal(
    placementFor({ ...answers, pullups: 9, dips: 14 }).level,
    "beginner",
  );
  // 0 muscle-ups is Beginner (Josh, 5 Dec): it breaks a Beginner/Intermediate
  // tie towards Beginner, and 1–5 counts as Intermediate.
  assert.equal(
    placementFor({ ...answers, pullups: 9, dips: 14, muscleups: 0 }).level,
    "beginner",
  );
  assert.equal(
    placementFor({ ...answers, pullups: 9, muscleups: 0 }).level,
    "beginner",
  );
  assert.equal(
    placementFor({ ...answers, pullups: 9, muscleups: 1 }).level,
    "intermediate",
  );
  assert.equal(
    placementFor({ ...answers, pullups: 9, muscleups: 5 }).level,
    "intermediate",
  );
  // The boundary values of every other fundamental still follow the table.
  assert.equal(
    placementFor({
      ...answers,
      pullups: 10,
      dips: 15,
      pushups: 20,
      muscleups: 0,
    }).level,
    "intermediate",
  );
  assert.equal(
    placementFor({
      ...answers,
      pullups: 20,
      dips: 30,
      pushups: 50,
      muscleups: 5,
    }).level,
    "intermediate",
  );
  assert.equal(placementFor({ ...answers, needsDiscussion: true }).level, null);
});
test("a customer who cannot do one rep starts in Beginner with Josh's easier options", () => {
  for (const zero of ["pullups", "dips", "pushups"]) {
    // Even when every other answer is Advanced, a zero fundamental is Beginner.
    const placement = placementFor({
      ...answers,
      pullups: 25,
      dips: 40,
      pushups: 60,
      muscleups: 8,
      [zero]: 0,
      offer: "programme",
    });
    assert.equal(placement.level, "beginner", zero);
    assert.equal(placement.assistance.length, 1, zero);
    assert.match(
      placement.suggestion,
      /£50 personalised plan or online coaching/,
    );
    assert.doesNotMatch(placement.reason, /Josh needs to check/);
  }
  const all = placementFor({
    ...answers,
    pullups: 0,
    dips: 0,
    pushups: 0,
    muscleups: 0,
    offer: "pdf",
  });
  assert.equal(all.level, "beginner");
  // Only progressions from the Beginner guide's "too hard" table are offered.
  const advice = all.assistance.join(" ");
  assert.match(advice, /resistance band, or slow lowers/);
  assert.match(advice, /bench dips/);
  assert.match(advice, /hands on a bench/);
  assert.equal(all.assistance.length, 3);
  // Customers already buying a personalised plan are not upsold.
  assert.equal(
    placementFor({ ...answers, pullups: 0, offer: "coaching" }).suggestion,
    undefined,
  );
  assert.equal(
    placementFor({ ...answers, pullups: 0, offer: "customised" }).suggestion,
    undefined,
  );
  // Non-zero customers get no assistance block.
  assert.equal(placementFor(answers).assistance, undefined);
});
test("an injury or pain answer flags the request for Josh to review first", () => {
  assert.equal(placementFor(answers).flag, undefined);
  const flagged = placementFor({ ...answers, injury: true });
  assert.equal(flagged.flag, "injury");
  assert.equal(flagged.level, "intermediate");
  assert.match(flagged.reason, /Josh will look at your answers himself/);
  // The flag also survives a discussion request.
  const both = placementFor({
    ...answers,
    injury: true,
    needsDiscussion: true,
  });
  assert.equal(both.level, null);
  assert.equal(both.flag, "injury");
});
test("weighted requests follow Josh's minimums and the bodyweight-only Beginner level", () => {
  assert.deepEqual(weightedMinimums, { pullups: 10, dips: 15, squats: 20 });
  const ready = placementFor({
    ...answers,
    pullups: 10,
    dips: 15,
    weighted: true,
  });
  assert.equal(ready.weighted, "available");
  assert.match(ready.reason, /10 clean pull-ups, 15 dips and 20 squats/);
  // Intermediate by the other rep counts, but below the weighted minimum.
  const short = placementFor({
    ...answers,
    pullups: 9,
    dips: 20,
    pushups: 25,
    muscleups: 3,
    weighted: true,
  });
  assert.equal(short.level, "intermediate");
  assert.equal(short.weighted, "bodyweight-first");
  assert.equal(
    placementFor({ ...answers, dips: 14, pullups: 20, weighted: true })
      .weighted,
    "bodyweight-first",
  );
  const beginner = placementFor({
    ...answers,
    pullups: 5,
    dips: 5,
    pushups: 5,
    muscleups: 0,
    weighted: true,
  });
  assert.equal(beginner.level, "beginner");
  assert.equal(beginner.weighted, "bodyweight-first");
  assert.equal(placementFor(answers).weighted, undefined);
});
test("the intake schema drops equipment, asks for a goal only on personalised plans and validates new answers", () => {
  const parse = (extra) => intakeSchema.safeParse({ ...answers, ...extra });
  // Old clients and saved requests that still carry equipment keep working.
  const legacy = parse({ equipment: "Pull-up and dip bars" });
  assert.equal(legacy.success, true);
  assert.equal("equipment" in legacy.data, false);
  // The goal is a fixed choice, required for the £50 plan and coaching only.
  for (const goal of ["endurance", "strength", "build-muscle"])
    assert.equal(parse({ goal }).data.goal, goal);
  assert.equal(parse({ goal: "Build endurance" }).success, false);
  for (const offer of ["customised", "coaching"]) {
    assert.equal(parse({ offer, goal: undefined }).success, false, offer);
    assert.equal(parse({ offer }).data.goal, "endurance", offer);
  }
  for (const offer of ["programme", "pdf"]) {
    assert.equal(parse({ offer, goal: undefined }).success, true, offer);
    assert.equal("goal" in parse({ offer }).data, false, offer);
  }
  // The two new questions are required, and an injury note needs an injury.
  for (const key of ["weighted", "injury"]) {
    const { [key]: _omitted, ...rest } = answers;
    assert.equal(intakeSchema.safeParse(rest).success, false, key);
  }
  assert.equal(
    parse({ injury: true, injuryNote: " Sore elbow " }).data.injuryNote,
    "Sore elbow",
  );
  assert.equal(
    "injuryNote" in parse({ injury: false, injuryNote: "x" }).data,
    false,
  );
  assert.equal(
    parse({ injury: true, injuryNote: "x".repeat(501) }).success,
    false,
  );
  assert.equal(parse({ unknown: 1 }).success, false);
});
test("private drafts require exact approval and confirmed payment; delivered versions are immutable", async (t) => {
  const db = await openTestDatabase();
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-plans-"));
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: false,
    mediaDirectory: directory,
    stripeWebhookSecret: "whsec_fixture",
    coachingTwelveWeekPriceId: "price_Block",
  };
  const notices = [];
  const orderId = randomUUID();
  const stripe = {
    checkout: {
      sessions: {
        retrieve: async () => ({
          status: "complete",
          payment_status: "paid",
          livemode: false,
          mode: "payment",
          client_reference_id: orderId,
          metadata: { coachingOrderId: orderId },
          customer: "cus_fixture",
          line_items: {
            has_more: false,
            data: [{ price: "price_Block", quantity: 1 }],
          },
          currency: "gbp",
          amount_total: 50000,
          payment_intent: "pi_fixture",
        }),
      },
    },
    paymentIntents: {
      retrieve: async () => ({
        id: "pi_fixture",
        status: "succeeded",
        livemode: false,
        currency: "gbp",
        amount_received: 50000,
        customer: "cus_fixture",
        latest_charge: {
          paid: true,
          refunded: false,
          disputed: false,
          amount_refunded: 0,
          payment_intent: "pi_fixture",
        },
      }),
    },
  };
  const app = await buildApp({
    db,
    config,
    stripe,
    sendNotice: async (...args) => notices.push(args),
  });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  let ip = 0;
  async function actor(role = "student", verified = true) {
    const id = randomUUID(),
      token = randomUUID();
    await db.query(
      "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,$3,$4,$5,$6)",
      [id, `${id}@example.test`, "Fixture customer", "unused", role, verified],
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
          remoteAddress: `127.0.0.${++ip}`,
          headers: {
            origin: config.origin,
            cookie: `jathleteb=${token}`,
            "x-csrf-token": "fixture",
          },
        }),
    };
  }
  const customer = await actor(),
    other = await actor(),
    coach = await actor("coach"),
    unverified = await actor("student", false);
  assert.equal((await app.inject("/api/training-intakes")).statusCode, 401);
  assert.equal(
    (await customer.call("/api/admin/plan-reviews")).statusCode,
    403,
  );
  assert.equal(
    (await unverified.call("/api/training-intakes", "POST", answers))
      .statusCode,
    403,
  );
  assert.equal(
    (
      await customer.call("/api/training-intakes", "POST", {
        ...answers,
        days: 0,
      })
    ).statusCode,
    400,
  );
  const created = await customer.call("/api/training-intakes", "POST", answers);
  assert.equal(created.statusCode, 200);
  const intakeId = created.json().id;
  assert.deepEqual(
    (await other.call("/api/training-intakes")).json().intakes,
    [],
  );
  const fixed = (
    await customer.call("/api/training-intakes", "POST", {
      ...answers,
      offer: "programme",
    })
  ).json().id;
  assert.equal(
    (
      await coach.call("/api/admin/plan-reviews", "POST", {
        intakeId: fixed,
        level: "intermediate",
      })
    ).statusCode,
    409,
  );
  const draft = await coach.call("/api/admin/plan-reviews", "POST", {
    intakeId,
    level: "intermediate",
  });
  assert.equal(draft.statusCode, 200, draft.body);
  const root = `/api/admin/plan-reviews/${draft.json().id}`;
  assert.equal(
    (await coach.call(root + "/approve", "POST", { revision: 1 })).statusCode,
    409,
  );
  assert.equal(
    (
      await coach.call(root + "/generate", "POST", {
        revision: 1,
        feedback: "",
      })
    ).statusCode,
    409,
  );
  assert.equal(
    (await customer.call(root, "PUT", { revision: 1, body: "forged" }))
      .statusCode,
    403,
  );
  assert.equal(
    (
      await coach.call(root, "PUT", {
        revision: 1,
        body: "Private plan version two",
      })
    ).statusCode,
    200,
  );
  assert.equal(
    (await coach.call(root + "/approve", "POST", { revision: 1 })).statusCode,
    409,
  );
  assert.equal(
    (await coach.call(root + "/send", "POST", { revision: 2 })).statusCode,
    409,
  );
  assert.equal(
    (await coach.call(root + "/approve", "POST", { revision: 2 })).statusCode,
    200,
  );
  assert.equal(
    (
      await coach.call(root, "PUT", {
        revision: 2,
        body: "Private plan version three",
      })
    ).statusCode,
    200,
  );
  assert.equal(
    (await coach.call(root + "/send", "POST", { revision: 3 })).statusCode,
    409,
  );
  assert.equal(
    (await coach.call(root + "/approve", "POST", { revision: 3 })).statusCode,
    200,
  );
  assert.equal(
    (await coach.call(root + "/send", "POST", { revision: 3 })).statusCode,
    409,
  );
  const privateList = await customer.call("/api/training-intakes");
  assert.doesNotMatch(
    privateList.body,
    /Private plan|source_text|approved_revision/,
  );
  await db.query(
    "INSERT INTO coaching_orders(id,user_id,plan,price_id,amount,currency,status,session_id,payment_intent,customer_id,confirmed_at) VALUES($1,$2,'twelve-week','price_Block',50000,'gbp','paid','cs_fixture','pi_fixture','cus_fixture',now())",
    [orderId, customer.id],
  );
  await db.query(
    "INSERT INTO coaching_payment_blocks(payment_intent,reason) VALUES('pi_fixture','refunded')",
  );
  assert.equal(
    (await coach.call(root + "/send", "POST", { revision: 3 })).statusCode,
    409,
  );
  await db.query(
    "DELETE FROM coaching_payment_blocks WHERE payment_intent='pi_fixture'",
  );
  const sent = await coach.call(root + "/send", "POST", { revision: 3 });
  assert.equal(sent.statusCode, 200, sent.body);
  assert.equal(notices.length, 0, "approval and release do not silently email");
  assert.match(
    (await customer.call("/api/training-intakes")).body,
    /Private plan version three/,
  );
  assert.doesNotMatch(
    (await other.call("/api/training-intakes")).body,
    /Private plan/,
  );
  assert.equal(
    (
      await coach.call(root, "PUT", {
        revision: 3,
        body: "Replace delivered plan",
      })
    ).statusCode,
    409,
  );
  assert.equal(
    (await coach.call(root + "/send", "POST", { revision: 3 })).statusCode,
    409,
  );
  assert.equal(
    (await coach.call(root + "/notify", "POST", { revision: 3 })).statusCode,
    200,
  );
  assert.equal(
    (await coach.call(root + "/notify", "POST", { revision: 3 })).statusCode,
    200,
  );
  assert.equal(notices.length, 1);
  assert.match(notices[0][2], /learn\/training/);
  assert.doesNotMatch(notices[0][2], /Private plan/);
  // Coaching plans get follow-on versions; delivered versions never change.
  const mine = async () =>
    (await customer.call("/api/training-intakes"))
      .json()
      .intakes.find((i) => i.id === intakeId);
  assert.equal((await mine()).version, 1);
  // Coaching plans follow Josh's 4-weekly cadence (plan-builder answer 8):
  // the due date is 28 days after delivery, for the coach and the customer.
  const delivered = await db.query(
    "SELECT sent_at FROM plan_deliveries WHERE review_id=$1 AND version=1",
    [draft.json().id],
  );
  const due = new Date(
    new Date(delivered.rows[0].sent_at).getTime() + 28 * 86400000,
  ).toISOString();
  assert.equal((await mine()).next_update_due, due);
  assert.equal(
    (await coach.call("/api/admin/plan-reviews"))
      .json()
      .items.find((i) => i.intake_id === intakeId).next_update_due,
    due,
  );
  assert.equal(
    (await coach.call(root + "/revise", "POST", { revision: 2 })).statusCode,
    409,
  );
  assert.equal(
    (await coach.call(root + "/revise", "POST", { revision: 3 })).statusCode,
    200,
  );
  // A late notice makes no sense once a version has been delivered.
  assert.equal(
    (
      await coach.call(
        `/api/admin/training-intakes/${intakeId}/late`,
        "POST",
        {},
      )
    ).statusCode,
    409,
  );
  // While Josh edits version 2 the customer keeps version 1, with no late notice.
  let current = await mine();
  assert.equal(current.version, 1);
  assert.match(current.plan, /Private plan version three/);
  assert.equal(current.late_notice_at, null);
  assert.equal(
    (
      await coach.call(root, "PUT", {
        revision: 4,
        body: "Week two update",
        message: "Hi, here is your update.",
      })
    ).statusCode,
    200,
  );
  assert.equal(
    (await coach.call(root + "/approve", "POST", { revision: 5 })).statusCode,
    200,
  );
  // Changing only the message clears approval too.
  assert.equal(
    (
      await coach.call(root, "PUT", {
        revision: 5,
        body: "Week two update",
        message: "Hi, here is your updated week.",
      })
    ).statusCode,
    200,
  );
  assert.equal(
    (await coach.call(root + "/send", "POST", { revision: 6 })).statusCode,
    409,
  );
  assert.equal(
    (await coach.call(root + "/approve", "POST", { revision: 6 })).statusCode,
    200,
  );
  assert.match(
    (await other.call("/api/training-intakes")).body,
    /"intakes":\[\]/,
  );
  assert.equal(
    (await coach.call(root + "/send", "POST", { revision: 6 })).statusCode,
    200,
  );
  current = await mine();
  assert.equal(current.version, 2);
  assert.equal(current.plan, "Week two update");
  assert.equal(current.message, "Hi, here is your updated week.");
  const versions = (
    await db.query(
      "SELECT version,body FROM plan_deliveries WHERE review_id=$1 ORDER BY version",
      [draft.json().id],
    )
  ).rows;
  assert.equal(versions.length, 2);
  assert.match(versions[0].body, /Private plan version three/);
  const listed = (await coach.call("/api/admin/plan-reviews"))
    .json()
    .items.find((i) => i.intake_id === intakeId);
  assert.equal(listed.delivered_version, 2);
  // The new version can be announced by email once (new idempotency key).
  assert.equal(
    (await coach.call(root + "/notify", "POST", { revision: 6 })).statusCode,
    200,
  );
  assert.equal(notices.length, 2);
  config.groqKey = "fixture-key";
  config.aiFreeTierVerified = true;
  config.aiDataSettingsVerified = true;
  let modelCalls = 0;
  let unavailable = false;
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async (url, options) => {
    modelCalls++;
    assert.equal(url, "https://api.groq.com/openai/v1/chat/completions");
    const payload = JSON.parse(options.body);
    assert.equal(payload.model, "openai/gpt-oss-120b");
    // Josh's split for the customer's days goes with the draft request.
    const sent = JSON.parse(payload.messages[1].content);
    assert.deepEqual(sent.split, splitFor(sent.training.days));
    assert.equal(payload.tools, undefined);
    assert.doesNotMatch(options.body, /@example.test|Fixture customer/);
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: "Proposed starting week. Josh must review all changes.",
            },
          },
        ],
      }),
      { status: unavailable ? 429 : 200 },
    );
  };
  // An unsent request without consent cannot reach the provider.
  const aiIntake = (
    await customer.call("/api/training-intakes", "POST", {
      ...answers,
      aiConsent: true,
    })
  ).json().id;
  const aiDraft = (
    await coach.call("/api/admin/plan-reviews", "POST", {
      intakeId: aiIntake,
      level: "intermediate",
    })
  ).json().id;
  const aiRoot = `/api/admin/plan-reviews/${aiDraft}`;
  assert.equal(
    (
      await coach.call(aiRoot + "/generate", "POST", {
        revision: 1,
        feedback: "",
      })
    ).statusCode,
    200,
  );
  assert.equal(modelCalls, 1);
  assert.doesNotMatch(
    (await customer.call("/api/training-intakes")).body,
    /Proposed starting week/,
  );
  assert.equal(
    (await coach.call(aiRoot + "/approve", "POST", { revision: 2 })).statusCode,
    200,
  );
  unavailable = true;
  assert.equal(
    (
      await coach.call(aiRoot + "/generate", "POST", {
        revision: 2,
        feedback: "Reduce volume",
      })
    ).statusCode,
    409,
  );
  assert.equal(modelCalls, 2, "no retries or paid fallback");
  const unchanged = (
    await db.query(
      "SELECT revision,approved_revision FROM plan_reviews WHERE id=$1",
      [aiDraft],
    )
  ).rows[0];
  assert.deepEqual(unchanged, { revision: 2, approved_revision: 2 });
  const manualIntake = (
    await other.call("/api/training-intakes", "POST", answers)
  ).json().id;
  const manualDraft = (
    await coach.call("/api/admin/plan-reviews", "POST", {
      intakeId: manualIntake,
      level: "intermediate",
    })
  ).json().id;
  assert.equal(
    (
      await coach.call(
        `/api/admin/plan-reviews/${manualDraft}/generate`,
        "POST",
        { revision: 1, feedback: "" },
      )
    ).statusCode,
    409,
  );
  assert.equal(modelCalls, 2);
  // An injury answer flags the request, sorts it first and never reaches the AI.
  const hurt = await other.call("/api/training-intakes", "POST", {
    ...answers,
    aiConsent: true,
    injury: true,
    injuryNote: "Sore left elbow",
  });
  assert.equal(hurt.statusCode, 200, hurt.body);
  assert.equal(hurt.json().placement.flag, "injury");
  const hurtDraft = (
    await coach.call("/api/admin/plan-reviews", "POST", {
      intakeId: hurt.json().id,
      level: "intermediate",
    })
  ).json().id;
  const refused = await coach.call(
    `/api/admin/plan-reviews/${hurtDraft}/generate`,
    "POST",
    { revision: 1, feedback: "" },
  );
  assert.equal(refused.statusCode, 409);
  assert.match(refused.body, /injury/);
  assert.equal(modelCalls, 2, "injury answers are never sent to the provider");
  // A request saved before this change still loads, and its equipment answer is harmless.
  const legacyId = randomUUID();
  await db.query(
    "INSERT INTO training_intakes(id,user_id,answers,placement,created_at) VALUES($1,$2,$3,$4,now()+interval '1 hour')",
    [
      legacyId,
      customer.id,
      {
        goal: "Build endurance and improve my pull-ups",
        experience: "Two years",
        equipment: "Bars and bands",
        days: 4,
        pullups: 12,
        dips: 20,
        pushups: 25,
        muscleups: 2,
        needsDiscussion: false,
        age: "18+",
        aiConsent: false,
        offer: "coaching",
      },
      { level: "intermediate", reason: "Older placement." },
    ],
  );
  const queue = (await coach.call("/api/admin/plan-reviews")).json().items;
  assert.equal(
    queue[0].intake_id,
    hurt.json().id,
    "flagged requests come first",
  );
  const old = queue.find((item) => item.intake_id === legacyId);
  assert.equal(old.answers.equipment, "Bars and bands");
  // The coach sees Josh's split for personalised requests only.
  for (const item of queue)
    if (["customised", "coaching"].includes(item.answers.offer))
      assert.deepEqual(item.split, splitFor(Number(item.answers.days)));
    else assert.equal(item.split, null);
  assert.ok(queue.some((item) => item.split?.options));
  assert.equal(
    (await customer.call("/api/training-intakes"))
      .json()
      .intakes.some((item) => item.id === legacyId),
    true,
  );
  assert.equal(
    (
      await coach.call("/api/admin/plan-reviews", "POST", {
        intakeId: legacyId,
        level: "intermediate",
      })
    ).statusCode,
    200,
  );
  // The intake endpoint rejects a goal outside Josh's list for personalised plans.
  assert.equal(
    (
      await customer.call("/api/training-intakes", "POST", {
        ...answers,
        goal: "Lose weight fast",
      })
    ).statusCode,
    400,
  );
  assert.equal(
    (
      await customer.call("/api/training-intakes", "POST", {
        ...answers,
        offer: "customised",
        goal: undefined,
      })
    ).statusCode,
    400,
  );
  await db.query("DELETE FROM users WHERE id=$1", [other.id]);
  await db.query("DELETE FROM users WHERE id=$1", [customer.id]);
  assert.equal(
    (await db.query("SELECT * FROM plan_reviews")).rows.length,
    0,
    "deletion cascades private training data",
  );
});

test("Josh's day splits (plan-builder answer 4) and no invented split beyond 4 days", () => {
  assert.deepEqual(splitFor(1).options, [["Full body"]]);
  assert.deepEqual(splitFor(2).options, [
    ["Full body", "Full body"],
    ["Push", "Pull"],
  ]);
  assert.deepEqual(splitFor(3).options, [["Push", "Pull", "Legs"]]);
  assert.deepEqual(splitFor(4).options, [
    ["Upper body", "Legs", "Push", "Pull"],
  ]);
  assert.equal(splitFor(4).label, "Upper body, Legs, Push, Pull");
  for (const days of [5, 6, 7]) {
    assert.equal(splitFor(days).options, null);
    assert.match(splitFor(days).label, /choose it yourself/);
  }
});
