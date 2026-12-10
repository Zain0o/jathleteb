// Josh's 4 Dec rules for coaching and the 12-week programme: repeat a week
// after illness or a missed week, and retest after week 12.
//
// A repeat is one row per week Josh has had a coaching client repeat; it only
// shifts the client's training week. It stores no reason, so no health detail
// is recorded. A retest is the customer's four self-reported rep counts and
// the level Josh's rule gives them; Josh decides what happens next.
export async function migrateRepeatAndRetest(db) {
  await db.query(`CREATE TABLE coaching_week_repeats (
    id text PRIMARY KEY,
    order_id text NOT NULL REFERENCES coaching_orders(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    coach_id text REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query(
    "CREATE INDEX coaching_week_repeats_order ON coaching_week_repeats(order_id)",
  );
  await db.query(`CREATE TABLE level_retests (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source text NOT NULL CHECK (source IN ('programme','coaching')),
    ref text NOT NULL,
    from_level text CHECK (from_level IN ('beginner','intermediate','advanced')),
    pullups integer NOT NULL CHECK (pullups BETWEEN 0 AND 1000),
    dips integer NOT NULL CHECK (dips BETWEEN 0 AND 1000),
    pushups integer NOT NULL CHECK (pushups BETWEEN 0 AND 1000),
    muscleups integer NOT NULL CHECK (muscleups BETWEEN 0 AND 1000),
    result_level text NOT NULL CHECK (result_level IN ('beginner','intermediate','advanced')),
    outcome text NOT NULL CHECK (outcome IN ('move-up','stay','review')),
    created_at timestamptz NOT NULL DEFAULT now(),
    handled_at timestamptz,
    handled_by text REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE (source, ref)
  )`);
  await db.query("CREATE INDEX level_retests_user ON level_retests(user_id)");
}
