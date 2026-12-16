import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openTestDatabase } from "./test-support/database.mjs";
import { buildApp } from "./app.mjs";
import { digest } from "./security.mjs";
import { programmes } from "./programmes.mjs";

const variants = [
  "beginner-3-day-bodyweight",
  "beginner-5-day-bodyweight",
  "intermediate-3-day-bodyweight",
  "intermediate-3-day-weighted",
  "intermediate-5-day-bodyweight",
  "intermediate-5-day-weighted",
  "advanced-3-day-bodyweight",
  "advanced-3-day-weighted",
  "advanced-5-day-bodyweight",
  "advanced-5-day-weighted",
];

test("all ten final programmes load, cover twelve weeks and match their variant", () => {
  assert.deepEqual([...programmes.keys()].sort(), [...variants].sort());
  for (const p of programmes.values()) {
    assert.equal(p.phases[0].from, 1);
    assert.equal(p.phases.at(-1).to, 12);
    // Every training day listed in the weekly overview has a session, and the
    // number of sessions in the main blocks matches the 3- or 5-day variant.
    for (const phase of p.phases.filter((ph) => ph.from !== ph.to))
      assert.equal(phase.days.length, p.days, `${p.key} ${phase.label}`);
    const rows = p.phases.flatMap((ph) =>
      ph.days.flatMap((d) => d.sections.flatMap((s) => s.rows)),
    );
    const weightedRows = rows.filter((r) => /^weighted /i.test(r.name));
    if (p.weighted) assert.ok(weightedRows.length > 0, p.key);
    else assert.equal(weightedRows.length, 0, p.key);
    // Josh limits weighted work to dips, pull-ups and squats.
    for (const r of weightedRows)
      assert.match(r.name, /^Weighted (dips|pull-ups|squats)\b/i, p.key);
  }
  // Spot-check content against the PDFs.
  const monday = programmes
    .get("intermediate-5-day-bodyweight")
    .phases[0].days.find((d) => d.day === "Monday");
  assert.deepEqual(monday.sections[0].rows[2], {
    name: "Pull-ups",
    prescription: "8–10 sets × 7–8 reps",
    rest: "60–90 sec",
  });
});

test("weighted subtitles never say bodyweight and bodyweight subtitles stay correct", () => {
  for (const p of programmes.values()) {
    if (p.weighted) assert.doesNotMatch(p.subtitle, /bodyweight/i, p.key);
    else
      assert.equal(
        p.subtitle,
        "Push, pull, legs and core built on bodyweight strength.",
        p.key,
      );
  }
});

test("the £25 drafting sources carry the corrected intermediate dips natively", async () => {
  const { default: source } = await import(
    "./programme-sources/intermediate.json",
    { with: { type: "json" } }
  );
  assert.deepEqual(source.corrections, []);
  assert.match(source.text, /Dips\s+5\s+15–20 reps/);
  assert.doesNotMatch(source.text, /Dips\s+5\s+25–30 reps/);
});

test("programme content is returned only to entitled accounts and can never be a free sample", async (t) => {
  const db = await openTestDatabase();
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-prog-"));
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: false,
    mediaDirectory: directory,
  };
  const app = await buildApp({ db, config });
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
      "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,'Fixture','unused',$3,true)",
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
          remoteAddress: `127.0.1.${++ip}`,
          headers: {
            origin: config.origin,
            cookie: `jathleteb=${token}`,
            "x-csrf-token": "fixture",
          },
        }),
    };
  }
  const key = "intermediate-5-day-weighted";
  const course = (
    await db.query("SELECT * FROM courses WHERE programme_key=$1", [key])
  ).rows[0];
  // The migration adds every variant as an unpublished, unpriced draft.
  assert.equal(
    (
      await db.query(
        "SELECT count(*)::int AS n FROM courses WHERE programme_key IS NOT NULL AND NOT published AND NOT sample AND price_id IS NULL",
      )
    ).rows[0].n,
    10,
  );
  const buyer = await actor(),
    stranger = await actor(),
    coach = await actor("coach");
  // Unpublished drafts are hidden from the catalogue.
  assert.ok(
    !(await buyer.call("/api/courses"))
      .json()
      .courses.some((c) => c.id === course.id),
  );
  await db.query(
    "UPDATE courses SET published=true,price_id='price_Fixture' WHERE id=$1",
    [course.id],
  );
  const listed = (await stranger.call("/api/courses"))
    .json()
    .courses.find((c) => c.id === course.id);
  // The catalogue shows the variant, never the sessions.
  assert.deepEqual(listed.programme, {
    key,
    level: "intermediate",
    days: 5,
    weighted: true,
  });
  assert.equal(listed.programme_key, undefined);
  assert.equal((await app.inject(`/api/courses/${course.id}`)).statusCode, 401);
  const denied = await stranger.call(`/api/courses/${course.id}`);
  assert.equal(denied.statusCode, 403);
  assert.doesNotMatch(denied.body, /Weighted pull-ups/);
  // A free sample enrolment never unlocks a paid programme.
  assert.equal(
    (await stranger.call(`/api/courses/${course.id}/enrol`, "POST")).statusCode,
    403,
  );
  await db.query(
    "INSERT INTO enrolments(user_id,course_id,source) VALUES($1,$2,'sample')",
    [stranger.id, course.id],
  );
  assert.equal(
    (await stranger.call(`/api/courses/${course.id}`)).statusCode,
    403,
  );
  await db.query(
    "INSERT INTO enrolments(user_id,course_id,source,session_id) VALUES($1,$2,'stripe','cs_fixture')",
    [buyer.id, course.id],
  );
  const owned = await buyer.call(`/api/courses/${course.id}`);
  assert.equal(owned.statusCode, 200);
  const body = owned.json();
  assert.equal(body.programme.key, key);
  assert.equal(body.programme.phases.length, 4);
  assert.equal(body.programme.source, undefined);
  assert.equal(body.course.programme_key, undefined);
  // Revoked access (refund/dispute) removes the content again.
  await db.query(
    "UPDATE enrolments SET active=false WHERE user_id=$1 AND course_id=$2",
    [buyer.id, course.id],
  );
  assert.equal((await buyer.call(`/api/courses/${course.id}`)).statusCode, 403);
  assert.equal((await coach.call(`/api/courses/${course.id}`)).statusCode, 200);
  // Neither Coach Studio nor the database lets a programme become a sample.
  const edit = await coach.call(`/api/admin/courses/${course.id}`, "PUT", {
    title: course.title,
    level: course.level,
    description: course.description,
    image: course.image,
    sample: true,
    coaching: false,
    published: true,
    price_id: null,
  });
  assert.equal(edit.statusCode, 400);
  await assert.rejects(
    db.query("UPDATE courses SET sample=true WHERE id=$1", [course.id]),
  );
});
