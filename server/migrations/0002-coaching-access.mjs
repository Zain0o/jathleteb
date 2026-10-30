export async function migrateCoachingAccess(db) {
  await db.query(`CREATE TABLE coaching_payment_blocks (
    payment_intent text PRIMARY KEY, reason text NOT NULL CHECK(reason IN ('refunded','disputed'))
  )`);
  await db.query(`CREATE TABLE coaching_orders (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id),
    plan text NOT NULL CHECK(plan IN ('monthly','twelve-week')),
    price_id text NOT NULL,
    amount integer NOT NULL CHECK(amount > 0),
    currency text NOT NULL CHECK(currency='gbp'),
    session_id text UNIQUE,
    payment_intent text UNIQUE,
    subscription_id text UNIQUE,
    customer_id text,
    status text NOT NULL CHECK(status IN ('pending','paid','refunded','disputed','failed','revoked')),
    confirmed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query(
    "CREATE UNIQUE INDEX one_pending_coaching_checkout ON coaching_orders(user_id,plan) WHERE status='pending'",
  );
  await db.query(
    "CREATE INDEX coaching_orders_user ON coaching_orders(user_id,status)",
  );
}
