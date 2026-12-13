import { test } from "node:test";
import assert from "node:assert/strict";
import {
  intakeSchema,
  coachingRules,
  goalGuidance,
  progressionRule,
} from "./training-policy.mjs";
import { turnaround } from "./plan-reviews.mjs";

const base = {
  experience: "Two years of bar training",
  days: 3,
  pullups: 12,
  dips: 20,
  pushups: 30,
  muscleups: 1,
  weighted: false,
  injury: false,
  needsDiscussion: false,
  aiConsent: false,
  offer: "coaching",
  goal: "strength",
};

test("customers are 13 or over, and under-18s need a parent's or guardian's agreement", () => {
  assert.equal(intakeSchema.safeParse({ ...base }).success, false);
  const young = intakeSchema.safeParse({ ...base, age: "under-13" });
  assert.equal(young.success, false);
  assert.match(JSON.stringify(young.error.issues), /aged 13 and over/);
  assert.equal(
    intakeSchema.safeParse({ ...base, age: "13-17" }).success,
    false,
  );
  assert.equal(
    intakeSchema.safeParse({ ...base, age: "13-17", guardianConsent: false })
      .success,
    false,
  );
  const teen = intakeSchema.parse({
    ...base,
    age: "13-17",
    guardianConsent: true,
  });
  assert.equal(teen.guardianConsent, true);
  const adult = intakeSchema.parse({
    ...base,
    age: "18+",
    guardianConsent: true,
  });
  assert.equal(adult.guardianConsent, undefined);
});

test("paid personalised plans are due within 48 hours, then show a late message, never a past time", () => {
  const created = Date.parse("2026-12-12T10:00:00Z");
  const hour = 3600 * 1000;
  const row = {
    answers: { offer: "customised" },
    created_at: new Date(created).toISOString(),
    paid_at: new Date(created - hour).toISOString(),
    latest_request: true,
    late_notice_at: null,
  };
  assert.deepEqual(turnaround(row, false, created + hour), {
    expected_by: new Date(created + 48 * hour).toISOString(),
    late: false,
  });
  assert.deepEqual(turnaround(row, false, created + 49 * hour), {
    expected_by: new Date(created + 96 * hour).toISOString(),
    late: true,
  });
  // Once the late window has passed too, no time is promised.
  assert.deepEqual(turnaround(row, false, created + 200 * hour), {
    late: true,
  });
  // Paying after the questionnaire starts the clock at payment.
  const paidLater = {
    ...row,
    paid_at: new Date(created + 10 * hour).toISOString(),
  };
  assert.equal(
    turnaround(paidLater, false, created + 11 * hour).expected_by,
    new Date(created + 58 * hour).toISOString(),
  );
  const notice = created + 10 * hour;
  assert.deepEqual(
    turnaround(
      { ...row, late_notice_at: new Date(notice).toISOString() },
      false,
      created + 11 * hour,
    ),
    { expected_by: new Date(notice + 48 * hour).toISOString(), late: true },
  );
  // No payment, a replaced request, a delivered plan or a fixed product: no promise.
  assert.deepEqual(
    turnaround({ ...row, paid_at: null }, false, created + 49 * hour),
    {},
  );
  assert.deepEqual(
    turnaround({ ...row, latest_request: false }, false, created + 49 * hour),
    {},
  );
  assert.deepEqual(turnaround(row, true, created + 49 * hour), {});
  assert.deepEqual(
    turnaround({ ...row, answers: { offer: "programme" } }, false, created),
    {},
  );
});

test("the questionnaire alone makes no delivery promise; a paid £50 order starts the 48 hours", async (t) => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const { randomUUID } = await import("node:crypto");
  const { openTestDatabase } = await import("./test-support/database.mjs");
  const { buildApp } = await import("./app.mjs");
  const { digest } = await import("./security.mjs");
  const directory = await mkdtemp(
    path.join(os.tmpdir(), "jathleteb-turnaround-"),
  );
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
  const make = async (role) => {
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
          headers: {
            origin: config.origin,
            cookie: `jathleteb=${token}`,
            "x-csrf-token": "fixture",
          },
        }),
    };
  };
  const customer = await make("student"),
    coach = await make("coach");
  const intake = { ...base, offer: "customised", age: "18+" };
  const first = (
    await customer.call("/api/training-intakes", "POST", intake)
  ).json().id;
  const mine = async (id) =>
    (await customer.call("/api/training-intakes"))
      .json()
      .intakes.find((i) => i.id === id);
  // Not bought: no promise, no late state, nothing overdue for Josh.
  assert.equal((await mine(first)).expected_by, undefined);
  assert.equal((await mine(first)).late, undefined);
  await db.query(
    "INSERT INTO orders(id,user_id,course_id,status,payment_intent,created_at) VALUES($1,$2,'customised-plan','paid','pi_turnaround',now())",
    [randomUUID(), customer.id],
  );
  const paid = await mine(first);
  assert.equal(paid.late, false);
  assert.ok(new Date(paid.expected_by) > new Date());
  assert.ok(
    (await coach.call("/api/admin/plan-reviews"))
      .json()
      .items.find((i) => i.intake_id === first).expected_by,
  );
  // A newer personalised request replaces the older one's promise.
  const second = (
    await customer.call("/api/training-intakes", "POST", intake)
  ).json().id;
  assert.equal((await mine(first)).expected_by, undefined);
  assert.ok((await mine(second)).expected_by);
});

test("drafting rules carry Josh's goal guidance and his moving-up rule", () => {
  assert.match(coachingRules, /slightly comfortable/);
  assert.match(progressionRule, /top of the range in a session/);
  assert.match(coachingRules, /30 pull-up max does sets of 20–25/);
  assert.match(coachingRules, /drop sets and pyramid sets/);
  assert.match(
    goalGuidance.strength,
    /high pulls, pseudo push-ups and elevated pike push-ups/,
  );
  // Not answered yet: the draft asks Josh rather than inventing it.
  assert.equal(goalGuidance["build-muscle"], null);
  assert.match(coachingRules, /build muscle \/ look", ask Josh/);
});
