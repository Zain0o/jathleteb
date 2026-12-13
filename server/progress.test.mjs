import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openTestDatabase } from "./test-support/database.mjs";
import { buildApp } from "./app.mjs";
import { digest } from "./security.mjs";
import { blockProgress } from "./progress.mjs";
import { levelForReps, placementFor } from "./training-policy.mjs";
import { levelForReps as landingLevel, programmes } from "../src/data.ts";

const DAY = 86400000;
const order = (plan, days, repeats = 0, now = Date.parse("2026-12-10")) => ({
  plan,
  repeats,
  confirmed_at: new Date(now - days * DAY),
  now,
});
const progress = (plan, days, repeats = 0) => {
  const o = order(plan, days, repeats);
  return blockProgress(o, o.now);
};

test("training week is the calendar week minus the weeks Josh had the client repeat", () => {
  // Day 0-6 is week 1; a repeat needs a finished week to go back over.
  assert.equal(progress("twelve-week", 0).trainingWeek, 1);
  assert.equal(progress("twelve-week", 0).canRepeat, false);
  assert.equal(progress("twelve-week", 6).canRepeat, false);
  assert.equal(progress("twelve-week", 7).trainingWeek, 2);
  assert.equal(progress("twelve-week", 7).canRepeat, true);
  // One repeat in calendar week 5: the client goes back to training week 4.
  const repeated = progress("twelve-week", 28, 1);
  assert.equal(repeated.trainingWeek, 4);
  assert.equal(repeated.repeats, 1);
  // Repeats can never push the client below week 1: four weeks have finished
  // by day 28, so the fifth repeat is the first that has nothing to go over.
  assert.equal(progress("twelve-week", 28, 3).canRepeat, true);
  assert.equal(progress("twelve-week", 28, 4).canRepeat, false);
  assert.equal(progress("twelve-week", 28, 4).trainingWeek, 1);
  // Repeats do not extend access; the block still ends after 4 or 12 weeks.
  assert.equal(progress("four-week", 27, 1).current, true);
  assert.equal(progress("four-week", 29, 1).current, false);
  assert.equal(progress("four-week", 29, 1).canRepeat, false);
  // Week 12 finishes later by the number of weeks repeated.
  assert.equal(progress("twelve-week", 84).finished, true);
  assert.equal(progress("twelve-week", 84, 1).finished, false);
  assert.equal(progress("twelve-week", 91, 1).finished, true);
  assert.equal(
    progress("twelve-week", 0, 2).retestAt,
    new Date(Date.parse("2026-12-10") + 14 * 7 * DAY).toISOString(),
  );
});

test("the retest uses the same four-answer rule as the intake quiz", () => {
  const reps = (pullups, dips, pushups, muscleups) => ({
    pullups,
    dips,
    pushups,
    muscleups,
  });
  assert.equal(levelForReps(reps(5, 10, 15, 0)).level, "beginner");
  assert.equal(levelForReps(reps(12, 20, 30, 2)).level, "intermediate");
  assert.equal(levelForReps(reps(25, 35, 60, 8)).level, "advanced");
  // A tie goes to the lower level; a zero rep is Beginner.
  assert.equal(levelForReps(reps(12, 20, 5, 0)).level, "beginner");
  assert.equal(levelForReps(reps(25, 35, 0, 8)).level, "beginner");
  // The intake quiz still gives the same answer.
  const answers = { ...reps(12, 20, 30, 2), needsDiscussion: false };
  assert.equal(placementFor(answers).level, "intermediate");
});

test("the landing level finder matches the platform quiz at every boundary", () => {
  // Values either side of each boundary in Josh's confirmed level table.
  const pulls = [0, 1, 9, 10, 20, 21, 40];
  const dips = [0, 1, 14, 15, 30, 31, 50];
  const pushes = [0, 1, 19, 20, 50, 51, 80];
  const muscles = [0, 1, 5, 6, 12];
  for (const pullups of pulls)
    for (const dipCount of dips)
      for (const pushups of pushes)
        for (const muscleups of muscles) {
          const reps = { pullups, dips: dipCount, pushups, muscleups };
          assert.equal(
            landingLevel(reps),
            levelForReps(reps).level,
            JSON.stringify(reps),
          );
        }
  // The landing level cards show the same table.
  assert.match(
    programmes.beginner.entry,
    /0-9 pull-ups, 0-14 dips, 0-19 push-ups/,
  );
  assert.match(programmes.beginner.entry, /assisted or negative reps/);
  assert.match(
    programmes.intermediate.entry,
    /10-20 pull-ups, 15-30 dips, 20-50 push-ups and 1-5 muscle-ups/,
  );
  assert.match(
    programmes.advanced.entry,
    /21\+ pull-ups, 31\+ dips, 51\+ push-ups and 6\+ muscle-ups/,
  );
});

test("Josh repeats a week for a coaching client and the client sees their training week", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-repeat-"));
  const db = await openTestDatabase();
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: false,
    mediaDirectory: directory,
  };
  const app = await buildApp({ db, config, sendNotice: async () => {} });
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
      "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,'Fixture client','unused',$3,$4)",
      [id, `${id}@example.test`, role, verified],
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
          remoteAddress: `127.0.4.${++ip}`,
          headers: {
            origin: config.origin,
            cookie: `jathleteb=${token}`,
            "x-csrf-token": "fixture",
          },
        }),
    };
  }
  const paidBlock = async (user, daysAgo, plan = "twelve-week") => {
    const id = randomUUID();
    await db.query(
      `INSERT INTO coaching_orders(id,user_id,plan,price_id,amount,currency,status,confirmed_at,created_at,payment_intent)
      VALUES($1,$2,$3,$4,$5,'gbp','paid',now()-($6 || ' days')::interval,now()-($6 || ' days')::interval,$7)`,
      [
        id,
        user.id,
        plan,
        plan === "four-week" ? "price_Four" : "price_Twelve",
        plan === "four-week" ? 20000 : 50000,
        String(daysAgo),
        `pi_${id}`,
      ],
    );
    return id;
  };
  const coach = await actor("coach");
  const client = await actor();
  const repeat = (who, id, method = "POST") =>
    who.call(`/api/admin/coaching/orders/${id}/repeat-week`, method, {});
  const progress = async (who) =>
    (await who.call("/api/coaching")).json().progress;

  // Week 1: nothing finished yet, so nothing to repeat.
  const id = await paidBlock(client, 3);
  assert.equal((await progress(client)).trainingWeek, 1);
  assert.equal((await repeat(coach, id)).statusCode, 409);

  // Week 5: only Josh can repeat a week; the client cannot do it themselves.
  await db.query(
    "UPDATE coaching_orders SET confirmed_at=now()-interval '30 days' WHERE id=$1",
    [id],
  );
  assert.equal((await progress(client)).trainingWeek, 5);
  assert.equal((await repeat(client, id)).statusCode, 403);
  const listedBefore = (await coach.call("/api/admin")).json().coachingClients;
  assert.deepEqual(
    listedBefore.map((c) => [c.id, c.trainingWeek, c.canRepeat]),
    [[id, 5, true]],
  );
  const done = await repeat(coach, id);
  assert.equal(done.statusCode, 200, done.body);
  assert.equal(done.json().trainingWeek, 4);
  const mine = await progress(client);
  assert.equal(mine.trainingWeek, 4);
  assert.equal(mine.repeats, 1);
  assert.equal(mine.weeks, 12);
  // Repeats store no reason or health detail.
  const columns = (
    await db.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name='coaching_week_repeats' AND table_schema=current_schema() ORDER BY column_name",
    )
  ).rows.map((r) => r.column_name);
  assert.deepEqual(columns, [
    "coach_id",
    "created_at",
    "id",
    "order_id",
    "user_id",
  ]);

  // Repeats stop where the client would fall below week 1, and can be undone.
  for (let i = 0; i < 3; i++)
    assert.equal((await repeat(coach, id)).statusCode, 200);
  assert.equal((await progress(client)).trainingWeek, 1);
  const limit = await repeat(coach, id);
  assert.equal(limit.statusCode, 409);
  assert.match(limit.json().error, /no finished week/);
  const undone = await repeat(coach, id, "DELETE");
  assert.equal(undone.statusCode, 200);
  assert.equal(undone.json().trainingWeek, 2);
  assert.equal((await repeat(client, id, "DELETE")).statusCode, 403);
  // The audit trail records the coach's actions.
  assert.ok(
    (
      await db.query(
        "SELECT count(*)::int AS n FROM coach_audit WHERE route LIKE '%repeat-week'",
      )
    ).rows[0].n >= 5,
  );

  // A refunded block, an ended block and a stranger's order cannot be repeated.
  await db.query("UPDATE coaching_orders SET status='refunded' WHERE id=$1", [
    id,
  ]);
  assert.equal((await repeat(coach, id)).statusCode, 404);
  assert.equal(await progress(client), null);
  const ended = await paidBlock(await actor(), 100, "four-week");
  const late = await repeat(coach, ended);
  assert.equal(late.statusCode, 409);
  assert.match(late.json().error, /has ended/);
  assert.equal((await repeat(coach, randomUUID())).statusCode, 404);
  assert.equal((await repeat(coach, "not-an-id")).statusCode, 400);
  // Monthly subscribers have no weeks.
  const monthly = await actor();
  const monthlyId = randomUUID();
  await db.query(
    `INSERT INTO coaching_orders(id,user_id,plan,price_id,amount,currency,status,confirmed_at)
    VALUES($1,$2,'monthly','price_Monthly',20000,'gbp','paid',now()-interval '30 days')`,
    [monthlyId, monthly.id],
  );
  assert.equal(await progress(monthly), null);
  assert.equal((await repeat(coach, monthlyId)).statusCode, 404);
});

test("after week 12 a customer retests and Josh sees whether they move up", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-retest-"));
  const db = await openTestDatabase();
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: false,
    mediaDirectory: directory,
  };
  const app = await buildApp({ db, config, sendNotice: async () => {} });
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
      "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,'Fixture client','unused',$3,$4)",
      [id, `${id}@example.test`, role, verified],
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
          remoteAddress: `127.0.5.${++ip}`,
          headers: {
            origin: config.origin,
            cookie: `jathleteb=${token}`,
            "x-csrf-token": "fixture",
          },
        }),
    };
  }
  const coach = await actor("coach");
  const retests = async (who) =>
    (await who.call("/api/retests")).json().retests;
  const submit = (who, key, reps) =>
    who.call("/api/retests", "POST", { key, ...reps });
  const ready = { pullups: 12, dips: 20, pushups: 30, muscleups: 2 };

  // A 12-week programme: no retest until week 12 is done, counted from the
  // first time the customer opened it.
  const buyer = await actor();
  const course = "beginner-3-day-bodyweight";
  const session = `cs_retest_${randomUUID()}`;
  await db.query(
    "INSERT INTO orders(id,user_id,course_id,session_id,payment_intent,amount,currency,status) VALUES($1,$2,$3,$4,$5,25000,'gbp','paid')",
    [randomUUID(), buyer.id, course, session, `pi_${session}`],
  );
  await db.query(
    "INSERT INTO enrolments(user_id,course_id,source,session_id) VALUES($1,$2,'stripe',$3)",
    [buyer.id, course, session],
  );
  // Never opened: no retest is offered.
  assert.deepEqual(await retests(buyer), []);
  await db.query(
    "UPDATE enrolments SET first_opened_at=now()-interval '40 days' WHERE user_id=$1",
    [buyer.id],
  );
  const early = (await retests(buyer))[0];
  assert.equal(early.key, `programme:${course}`);
  assert.equal(early.level, "beginner");
  assert.equal(early.eligible, false);
  assert.equal("ref" in early, false, "internal references stay on the server");
  const tooSoon = await submit(buyer, early.key, ready);
  assert.equal(tooSoon.statusCode, 409);
  assert.match(tooSoon.json().error, /finished week 12/);

  await db.query(
    "UPDATE enrolments SET first_opened_at=now()-interval '85 days' WHERE user_id=$1",
    [buyer.id],
  );
  assert.equal((await retests(buyer))[0].eligible, true);
  // Validation: whole numbers only, and nobody else's retest.
  assert.equal(
    (await submit(buyer, early.key, { ...ready, dips: -1 })).statusCode,
    400,
  );
  assert.equal(
    (await submit(buyer, early.key, { ...ready, dips: 1.5 })).statusCode,
    400,
  );
  assert.equal((await submit(buyer, "programme:nope", ready)).statusCode, 404);
  assert.equal((await submit(await actor(), early.key, ready)).statusCode, 404);
  assert.equal(
    (await submit(await actor("student", false), early.key, ready)).statusCode,
    403,
  );
  // Most answers now put them in Intermediate, one level up from Beginner.
  const moved = await submit(buyer, early.key, ready);
  assert.equal(moved.statusCode, 200, moved.body);
  assert.deepEqual(moved.json(), {
    level: "intermediate",
    outcome: "move-up",
    fromLevel: "beginner",
  });
  const original = (await coach.call("/api/admin")).json().retests[0];
  // A mistake can be corrected until Josh has handled it.
  const corrected = await submit(buyer, early.key, {
    ...ready,
    pullups: 3,
    dips: 5,
  });
  assert.equal(corrected.json().outcome, "stay");
  // A coach viewing the old answers must reload before handling a correction.
  assert.equal(
    (await coach.call(`/api/admin/retests/${original.id}/handled`, "POST", {}))
      .statusCode,
    404,
  );
  assert.equal((await retests(buyer))[0].result.handled, false);
  assert.equal(
    (await db.query("SELECT count(*)::int n FROM level_retests")).rows[0].n,
    1,
  );
  await submit(buyer, early.key, ready);

  const listed = (await coach.call("/api/admin")).json().retests;
  assert.equal(listed.length, 1);
  assert.deepEqual(
    [
      listed[0].source,
      listed[0].from_level,
      listed[0].result_level,
      listed[0].outcome,
      listed[0].handled_at,
    ],
    ["programme", "beginner", "intermediate", "move-up", null],
  );
  assert.equal(
    (await buyer.call(`/api/admin/retests/${listed[0].id}/handled`, "POST", {}))
      .statusCode,
    403,
  );
  assert.equal(
    (await coach.call(`/api/admin/retests/${listed[0].id}/handled`, "POST", {}))
      .statusCode,
    200,
  );
  assert.equal(
    (await coach.call(`/api/admin/retests/${randomUUID()}/handled`, "POST", {}))
      .statusCode,
    404,
  );
  assert.equal((await retests(buyer))[0].result.handled, true);
  const locked = await submit(buyer, early.key, ready);
  assert.equal(locked.statusCode, 409);
  assert.match(locked.json().error, /already reviewed/);

  // 12-week coaching: eligible when training week 12 is done, so every week
  // Josh had them repeat pushes the retest back by a week. No retest for 4 weeks.
  const client = await actor();
  const orderId = randomUUID();
  await db.query(
    `INSERT INTO coaching_orders(id,user_id,plan,price_id,amount,currency,status,confirmed_at,payment_intent)
    VALUES($1,$2,'twelve-week','price_Twelve',50000,'gbp','paid',now()-interval '85 days',$3)`,
    [orderId, client.id, `pi_${orderId}`],
  );
  const four = await actor();
  await db.query(
    `INSERT INTO coaching_orders(id,user_id,plan,price_id,amount,currency,status,confirmed_at,payment_intent)
    VALUES($1,$2,'four-week','price_Four',20000,'gbp','paid',now()-interval '60 days',$3)`,
    [randomUUID(), four.id, `pi_four_${orderId}`],
  );
  assert.deepEqual(await retests(four), []);
  // No plan sent yet: Josh decides where they start, so the outcome is "review".
  const key = `coaching:${orderId}`;
  assert.equal((await retests(client))[0].level, null);
  assert.equal((await retests(client))[0].eligible, true);
  assert.equal((await submit(client, key, ready)).json().outcome, "review");
  // Josh's chosen source level for their coaching plan is the starting level.
  const intake = randomUUID(),
    review = randomUUID();
  await db.query(
    "INSERT INTO training_intakes(id,user_id,answers,placement) VALUES($1,$2,$3,$4)",
    [intake, client.id, { offer: "coaching" }, { level: "beginner" }],
  );
  await db.query(
    "INSERT INTO plan_reviews(id,intake_id,source_level,source_text,sent_at) VALUES($1,$2,'intermediate','source',now())",
    [review, intake],
  );
  assert.equal((await retests(client))[0].level, "intermediate");
  const same = await submit(client, key, ready);
  assert.deepEqual(same.json(), {
    level: "intermediate",
    outcome: "stay",
    fromLevel: "intermediate",
  });
  const up = await submit(client, key, {
    pullups: 25,
    dips: 35,
    pushups: 60,
    muscleups: 8,
  });
  assert.equal(up.json().outcome, "move-up");
  assert.equal(up.json().level, "advanced");
  // Renewing early must not hide an earlier block's retest.
  const renewal = randomUUID();
  await db.query(
    `INSERT INTO coaching_orders(id,user_id,plan,price_id,amount,currency,status,confirmed_at)
    VALUES($1,$2,'twelve-week','price_Twelve',50000,'gbp','paid',now())`,
    [renewal, client.id],
  );
  const options = await retests(client);
  assert.deepEqual(
    options.map((o) => [o.key, o.eligible]),
    [
      [`coaching:${renewal}`, false],
      [key, true],
    ],
  );
  assert.notEqual(options[0].title, options[1].title);
  assert.equal(options[1].result.outcome, "move-up");
  assert.equal((await submit(client, key, ready)).statusCode, 200);
  await db.query("DELETE FROM coaching_orders WHERE id=$1", [renewal]);
  // A repeated week delays the retest by a week.
  await db.query("DELETE FROM level_retests WHERE user_id=$1", [client.id]);
  await db.query(
    "INSERT INTO coaching_week_repeats(id,order_id,user_id) VALUES($1,$2,$3)",
    [randomUUID(), orderId, client.id],
  );
  assert.equal((await retests(client))[0].eligible, false);
  assert.equal((await submit(client, key, ready)).statusCode, 409);
  // A refunded block has no retest.
  await db.query("UPDATE coaching_orders SET status='refunded' WHERE id=$1", [
    orderId,
  ]);
  assert.deepEqual(await retests(client), []);
});
