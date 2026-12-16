import { faker } from "@faker-js/faker";

const USER_COLUMNS = [
  "id",
  "email",
  "name",
  "password_hash",
  "role",
  "verified",
  "progress_revision",
  "created_at",
];
const ORDER_COLUMNS = [
  "id",
  "user_id",
  "course_id",
  "session_id",
  "payment_intent",
  "amount",
  "currency",
  "status",
  "checkout_params",
  "consent_at",
  "consent_version",
  "consent_kind",
  "confirmation_sent_at",
  "confirmation_claim",
  "confirmation_retry_at",
  "confirmation_payload",
  "paid_at",
  "created_at",
];
const COACHING_ORDER_COLUMNS = [
  "id",
  "user_id",
  "plan",
  "price_id",
  "amount",
  "currency",
  "session_id",
  "payment_intent",
  "subscription_id",
  "customer_id",
  "status",
  "confirmed_at",
  "checkout_params",
  "consent_at",
  "consent_version",
  "confirmation_sent_at",
  "confirmation_claim",
  "confirmation_retry_at",
  "confirmation_payload",
  "created_at",
];
const ENROLMENT_COLUMNS = [
  "user_id",
  "course_id",
  "source",
  "active",
  "session_id",
  "first_opened_at",
  "created_at",
];
const LESSON_PROGRESS_COLUMNS = ["user_id", "lesson_id", "completed_at"];

const FROM = "2026-01-01T00:00:00.000Z";
const TO = "2026-11-30T23:59:59.999Z";

let emailCounter = 0;

export function seedBuilders(seed) {
  faker.seed(seed);
  // The counter is part of the seeded fixture state so emails repeat with ids.
  emailCounter = faker.number.int({ min: 1000, max: 999999999 });
}

function fixtureTimestamp() {
  return faker.date.between({ from: FROM, to: TO }).toISOString();
}

function fixtureId() {
  return faker.string.uuid();
}

function fixtureEmail() {
  emailCounter += 1;
  return `fixture-client-${emailCounter}@example.test`;
}

function requireParents(builder, overrides, keys) {
  for (const key of keys)
    if (overrides[key] === undefined || overrides[key] === null)
      throw new Error(`${builder} requires ${key} in overrides.`);
}

async function insert(db, table, allowed, defaults, overrides) {
  for (const key of Object.keys(overrides))
    if (!allowed.includes(key))
      throw new Error(`Unknown ${table} column: ${key}`);
  const row = { ...defaults, ...overrides };
  const columns = Object.keys(row);
  const placeholders = columns.map((_, index) => `$${index + 1}`);
  const result = await db.query(
    `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders.join(", ")}) RETURNING *`,
    Object.values(row),
  );
  return result.rows[0];
}

export async function makeUser(db, overrides = {}) {
  return insert(
    db,
    "users",
    USER_COLUMNS,
    {
      id: fixtureId(),
      email: fixtureEmail(),
      name: "Fixture client",
      password_hash: "unused",
      role: "student",
      verified: false,
      progress_revision: 0,
      created_at: fixtureTimestamp(),
    },
    overrides,
  );
}

export async function makeOrder(db, overrides = {}) {
  requireParents("makeOrder", overrides, ["user_id", "course_id"]);
  const createdAt = fixtureTimestamp();
  return insert(
    db,
    "orders",
    ORDER_COLUMNS,
    {
      id: fixtureId(),
      session_id: null,
      payment_intent: null,
      amount: null,
      currency: null,
      status: "pending",
      confirmation_retry_at: createdAt,
      created_at: createdAt,
    },
    overrides,
  );
}

export async function makeCoachingOrder(db, overrides = {}) {
  requireParents("makeCoachingOrder", overrides, ["user_id"]);
  const createdAt = fixtureTimestamp();
  return insert(
    db,
    "coaching_orders",
    COACHING_ORDER_COLUMNS,
    {
      id: fixtureId(),
      plan: "twelve-week",
      price_id: "price_Twelve",
      amount: 50000,
      currency: "gbp",
      session_id: null,
      payment_intent: null,
      subscription_id: null,
      customer_id: null,
      status: "paid",
      confirmed_at: null,
      confirmation_retry_at: createdAt,
      created_at: createdAt,
    },
    overrides,
  );
}

export async function makeEnrolment(db, overrides = {}) {
  requireParents("makeEnrolment", overrides, ["user_id", "course_id"]);
  return insert(
    db,
    "enrolments",
    ENROLMENT_COLUMNS,
    {
      source: "sample",
      active: true,
      session_id: null,
      first_opened_at: null,
      created_at: fixtureTimestamp(),
    },
    overrides,
  );
}

export async function makeLessonProgress(db, overrides = {}) {
  requireParents("makeLessonProgress", overrides, ["user_id", "lesson_id"]);
  return insert(
    db,
    "lesson_progress",
    LESSON_PROGRESS_COLUMNS,
    { completed_at: fixtureTimestamp() },
    overrides,
  );
}
