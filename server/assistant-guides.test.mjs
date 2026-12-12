import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openTestDatabase } from "./test-support/database.mjs";
import { buildApp } from "./app.mjs";
import { digest } from "./security.mjs";
import { guideAnswers } from "./assistant-guide-content.mjs";

test("paid guide answers are served only to customers with an active paid enrolment", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-guides-"));
  const db = await openTestDatabase();
  const app = await buildApp({
    db,
    config: {
      origin: "http://127.0.0.1:5173",
      production: false,
      devMail: false,
      mediaDirectory: directory,
    },
  });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  let ip = 0;
  async function actor(role) {
    const id = randomUUID(),
      token = randomUUID();
    if (role) {
      await db.query(
        "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,'Fixture','unused',$3,true)",
        [id, `${id}@example.test`, role],
      );
      await db.query(
        "INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES($1,$2,'fixture',now()+interval '1 day')",
        [digest(token), id],
      );
    }
    return {
      id,
      call: (url) =>
        app.inject({
          url,
          remoteAddress: `127.0.8.${++ip}`,
          headers: role ? { cookie: `jathleteb=${token}` } : {},
        }),
    };
  }
  const paid = await actor("student"),
    unpaid = await actor("student"),
    revoked = await actor("student"),
    sample = await actor("student"),
    coach = await actor("coach"),
    visitor = await actor();
  const programme = (
    await db.query(
      "SELECT id FROM courses WHERE programme_key='beginner-3-day-bodyweight'",
    )
  ).rows[0].id;
  await db.query(
    "UPDATE courses SET published=true,price_id='price_X' WHERE id=$1",
    [programme],
  );
  await db.query(
    "INSERT INTO enrolments(user_id,course_id,source,active,session_id) VALUES($1,$2,'stripe',true,'cs_guide_paid'),($3,$2,'stripe',false,'cs_guide_revoked')",
    [paid.id, programme, revoked.id],
  );
  await db.query(
    "INSERT INTO courses(id,title,level,description,image,published,sample) VALUES('free-sample','Free sample','beginner','A free sample course','/images/athlete.webp',true,true)",
  );
  await db.query(
    "INSERT INTO enrolments(user_id,course_id,source,active) VALUES($1,'free-sample','sample',true)",
    [sample.id],
  );

  const topics = Object.keys(guideAnswers);
  assert.deepEqual(topics.sort(), [
    "equipment",
    "missed-week",
    "progress",
    "reading",
    "rest",
    "technique",
    "warmup",
  ]);
  const secrets = Object.values(guideAnswers);
  for (const topic of topics) {
    const url = `/api/assistant/guide/${topic}`;
    for (const who of [visitor, unpaid, revoked, sample]) {
      const r = await who.call(url);
      assert.equal(r.statusCode, 200);
      assert.deepEqual(r.json(), { entitled: false });
      for (const secret of secrets)
        assert.ok(!r.body.includes(secret.slice(0, 40)), topic);
    }
    for (const who of [paid, coach]) {
      const r = await who.call(url);
      assert.equal(r.statusCode, 200);
      assert.equal(r.json().entitled, true);
      assert.equal(r.json().reply, guideAnswers[topic]);
      assert.match(r.headers["cache-control"], /no-store/);
    }
  }
  assert.equal(
    (await visitor.call("/api/assistant/guide/nope")).statusCode,
    400,
  );

  // Coaching: an active paid 4- or 12-week block also gets the guide answers.
  const coachUrl = "/api/assistant/guide/technique";
  let n = 0;
  async function coachingOrder(userId, plan, status, daysAgo) {
    await db.query(
      `INSERT INTO coaching_orders(id,user_id,plan,price_id,amount,currency,status,confirmed_at)
       VALUES($1,$2,$3,'price_c',20000,'gbp',$4, CASE WHEN $5::int IS NULL THEN NULL ELSE now() - ($5::int * interval '1 day') END)`,
      [`co_${++n}`, userId, plan, status, daysAgo],
    );
  }
  for (const table of ["coaching_payment_blocks", "stripe_payment_states"]) {
    const who = await actor("student");
    await coachingOrder(who.id, "four-week", "paid", 1);
    await db.query(
      "UPDATE coaching_orders SET payment_intent=$1 WHERE user_id=$1",
      [who.id],
    );
    await db.query(
      `INSERT INTO ${table}(payment_intent,${table === "coaching_payment_blocks" ? "reason" : "status"}) VALUES($1,'disputed')`,
      [who.id],
    );
    assert.deepEqual((await who.call(coachUrl)).json(), { entitled: false });
  }
  const cases = [
    ["four-week", "paid", 5, true],
    ["twelve-week", "paid", 40, true],
    ["four-week", "paid", 29, false], // expired
    ["twelve-week", "paid", 85, false], // expired
    ["four-week", "refunded", 2, false],
    ["twelve-week", "disputed", 2, false],
    ["monthly", "paid", 2, false], // legacy monthly isn't a block
  ];
  for (const [plan, status, daysAgo, allowed] of cases) {
    const who = await actor("student");
    await coachingOrder(who.id, plan, status, daysAgo);
    const r = await who.call(coachUrl);
    assert.equal(r.json().entitled, allowed, `${plan} ${status} ${daysAgo}d`);
    if (!allowed) assert.ok(!r.body.includes("overhand grip"));
  }
});
