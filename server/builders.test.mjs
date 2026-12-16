import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { openTestDatabase } from "./test-support/database.mjs";
import { seedCourses } from "./seed.mjs";
import {
  makeUser,
  makeOrder,
  makeCoachingOrder,
  makeEnrolment,
  makeLessonProgress,
  seedBuilders,
} from "./test-support/builders.mjs";

const iso = (value) =>
  value instanceof Date ? value.toISOString() : String(value);

async function buildAll(seed) {
  const db = await openTestDatabase();
  try {
    await seedCourses(db);
    seedBuilders(seed);
    const user = await makeUser(db);
    const order = await makeOrder(db, {
      user_id: user.id,
      course_id: "beginner",
    });
    const coachingOrder = await makeCoachingOrder(db, { user_id: user.id });
    const enrolment = await makeEnrolment(db, {
      user_id: user.id,
      course_id: "beginner",
    });
    const lessonProgress = await makeLessonProgress(db, {
      user_id: user.id,
      lesson_id: "beginner-1",
    });
    return { user, order, coachingOrder, enrolment, lessonProgress };
  } finally {
    await db.close();
  }
}

test("the same seed gives identical rows from every builder", async () => {
  const first = await buildAll(134);
  const second = await buildAll(134);
  assert.deepEqual(first, second);
  assert.match(first.user.email, /^fixture-client-\d+@example\.test$/);
  assert.equal(first.user.name, "Fixture client");
  for (const [row, field] of [
    [first.user, "created_at"],
    [first.order, "created_at"],
    [first.coachingOrder, "created_at"],
    [first.enrolment, "created_at"],
    [first.lessonProgress, "completed_at"],
  ])
    assert.ok(row[field] instanceof Date, field);
});

test("a different seed gives different generated values", async () => {
  const first = await buildAll(134);
  const second = await buildAll(135);
  const generated = {
    user: ["id", "email", "created_at"],
    order: ["id", "created_at"],
    coachingOrder: ["id", "created_at"],
    enrolment: ["created_at"],
    lessonProgress: ["completed_at"],
  };
  for (const [builder, fields] of Object.entries(generated))
    for (const field of fields)
      assert.notEqual(
        iso(first[builder][field]),
        iso(second[builder][field]),
        `${builder}.${field}`,
      );
});

test("overrides win over builder defaults", async () => {
  const db = await openTestDatabase();
  try {
    await seedCourses(db);
    seedBuilders(134);
    const parent = await makeUser(db, {
      id: "override-parent",
      email: "override-parent-1@example.test",
      name: "Override parent",
      password_hash: "override-hash",
      role: "coach",
      verified: true,
      progress_revision: 3,
      created_at: "2026-05-01T00:00:00.000Z",
    });
    assert.equal(parent.id, "override-parent");
    assert.equal(parent.email, "override-parent-1@example.test");
    assert.equal(parent.name, "Override parent");
    assert.equal(parent.password_hash, "override-hash");
    assert.equal(parent.role, "coach");
    assert.equal(parent.verified, true);
    assert.equal(parent.progress_revision, 3);
    assert.equal(iso(parent.created_at), "2026-05-01T00:00:00.000Z");

    const order = await makeOrder(db, {
      id: "override-order",
      user_id: parent.id,
      course_id: "beginner",
      session_id: "cs_override",
      payment_intent: "pi_override",
      amount: 12345,
      currency: "gbp",
      status: "paid",
      checkout_params: { mode: "payment" },
      created_at: "2026-05-02T00:00:00.000Z",
    });
    assert.equal(order.id, "override-order");
    assert.equal(order.user_id, parent.id);
    assert.equal(order.course_id, "beginner");
    assert.equal(order.session_id, "cs_override");
    assert.equal(order.payment_intent, "pi_override");
    assert.equal(Number(order.amount), 12345);
    assert.equal(order.currency, "gbp");
    assert.equal(order.status, "paid");
    assert.deepEqual(order.checkout_params, { mode: "payment" });
    assert.equal(iso(order.created_at), "2026-05-02T00:00:00.000Z");

    const coachingOrder = await makeCoachingOrder(db, {
      id: "override-coaching",
      user_id: parent.id,
      plan: "four-week",
      price_id: "price_override",
      amount: 20000,
      currency: "gbp",
      status: "paid",
      session_id: "cs_coach_override",
      payment_intent: "pi_coach_override",
      subscription_id: "sub_override",
      customer_id: "cus_override",
      confirmed_at: "2026-05-03T00:00:00.000Z",
      created_at: "2026-05-04T00:00:00.000Z",
    });
    assert.equal(coachingOrder.id, "override-coaching");
    assert.equal(coachingOrder.user_id, parent.id);
    assert.equal(coachingOrder.plan, "four-week");
    assert.equal(coachingOrder.price_id, "price_override");
    assert.equal(coachingOrder.amount, 20000);
    assert.equal(coachingOrder.currency, "gbp");
    assert.equal(coachingOrder.status, "paid");
    assert.equal(coachingOrder.session_id, "cs_coach_override");
    assert.equal(coachingOrder.payment_intent, "pi_coach_override");
    assert.equal(coachingOrder.subscription_id, "sub_override");
    assert.equal(coachingOrder.customer_id, "cus_override");
    assert.equal(iso(coachingOrder.confirmed_at), "2026-05-03T00:00:00.000Z");
    assert.equal(iso(coachingOrder.created_at), "2026-05-04T00:00:00.000Z");

    const enrolment = await makeEnrolment(db, {
      user_id: parent.id,
      course_id: "intermediate",
      source: "stripe",
      active: false,
      session_id: "cs_enrol_override",
      first_opened_at: "2026-05-06T00:00:00.000Z",
      created_at: "2026-05-05T00:00:00.000Z",
    });
    assert.equal(enrolment.user_id, parent.id);
    assert.equal(enrolment.course_id, "intermediate");
    assert.equal(enrolment.source, "stripe");
    assert.equal(enrolment.active, false);
    assert.equal(enrolment.session_id, "cs_enrol_override");
    assert.equal(iso(enrolment.first_opened_at), "2026-05-06T00:00:00.000Z");
    assert.equal(iso(enrolment.created_at), "2026-05-05T00:00:00.000Z");

    const lessonProgress = await makeLessonProgress(db, {
      user_id: parent.id,
      lesson_id: "beginner-2",
      completed_at: "2026-05-07T00:00:00.000Z",
    });
    assert.equal(lessonProgress.user_id, parent.id);
    assert.equal(lessonProgress.lesson_id, "beginner-2");
    assert.equal(iso(lessonProgress.completed_at), "2026-05-07T00:00:00.000Z");
  } finally {
    await db.close();
  }
});

test("defaults satisfy the schema and required parent ids are explicit", async () => {
  const db = await openTestDatabase();
  try {
    await seedCourses(db);
    seedBuilders(134);
    const user = await makeUser(db);
    assert.deepEqual(
      {
        name: user.name,
        password_hash: user.password_hash,
        role: user.role,
        verified: user.verified,
        progress_revision: user.progress_revision,
      },
      {
        name: "Fixture client",
        password_hash: "unused",
        role: "student",
        verified: false,
        progress_revision: 0,
      },
    );
    await assert.rejects(makeOrder(db, { user_id: user.id }), /course_id/);
    await assert.rejects(makeOrder(db, { course_id: "beginner" }), /user_id/);
    await assert.rejects(makeCoachingOrder(db), /user_id/);
    await assert.rejects(makeEnrolment(db, { user_id: user.id }), /course_id/);
    await assert.rejects(
      makeLessonProgress(db, { user_id: user.id }),
      /lesson_id/,
    );
    const order = await makeOrder(db, {
      user_id: user.id,
      course_id: "beginner",
    });
    assert.equal(order.status, "pending");
    assert.equal(order.session_id, null);
    const coachingOrder = await makeCoachingOrder(db, { user_id: user.id });
    assert.equal(coachingOrder.plan, "twelve-week");
    assert.equal(coachingOrder.status, "paid");
    const enrolment = await makeEnrolment(db, {
      user_id: user.id,
      course_id: "beginner",
    });
    assert.equal(enrolment.source, "sample");
    assert.equal(enrolment.active, true);
    const lessonProgress = await makeLessonProgress(db, {
      user_id: user.id,
      lesson_id: "beginner-1",
    });
    assert.ok(lessonProgress.completed_at instanceof Date);
  } finally {
    await db.close();
  }
});

test("builders never read process.env, DATABASE_URL or .env files", async () => {
  const source = await readFile(
    new URL("./test-support/builders.mjs", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(source, /process\.env|DATABASE_URL|\.env\b/);
});

test("@faker-js/faker is pinned to 10.6.0 as a devDependency only", async () => {
  const pkg = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );
  assert.equal(pkg.devDependencies["@faker-js/faker"], "10.6.0");
  assert.equal(pkg.dependencies?.["@faker-js/faker"], undefined);
});
