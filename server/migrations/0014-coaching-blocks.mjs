// Four-week coaching blocks, the coaching capacity lock, the waiting list and
// Josh's "taking longer than expected" notices. Existing monthly subscriptions
// are kept and keep working; only new monthly sales stop.
export async function migrateCoachingBlocks(db) {
  await db.query(
    "ALTER TABLE coaching_orders DROP CONSTRAINT coaching_orders_plan_check",
  );
  await db.query(
    "ALTER TABLE coaching_orders ADD CONSTRAINT coaching_orders_plan_check CHECK (plan IN ('monthly','four-week','twelve-week'))",
  );
  // A single row locked by every coaching checkout to serialise the place count.
  await db.query(
    "CREATE TABLE coaching_capacity (id integer PRIMARY KEY CHECK (id = 1))",
  );
  await db.query("INSERT INTO coaching_capacity(id) VALUES(1)");
  await db.query(`CREATE TABLE coaching_waitlist (
    user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    contacted_at timestamptz
  )`);
  await db.query(
    "ALTER TABLE training_intakes ADD COLUMN late_notice_at timestamptz",
  );
  await db.query("ALTER TABLE checkins ADD COLUMN late_notice_at timestamptz");
}
