export async function migratePlanReviews(db) {
  await db.query(`CREATE TABLE training_intakes (
    id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    answers jsonb NOT NULL, placement jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query(
    "CREATE INDEX training_intakes_user ON training_intakes(user_id)",
  );
  await db.query(`CREATE TABLE plan_reviews (
    id text PRIMARY KEY, intake_id text NOT NULL UNIQUE REFERENCES training_intakes(id) ON DELETE CASCADE,
    source_level text NOT NULL, source_text text NOT NULL,
    body text NOT NULL DEFAULT '', revision integer NOT NULL DEFAULT 1,
    approved_revision integer, approved_by text REFERENCES users(id) ON DELETE SET NULL,
    sent_at timestamptz, email_sent_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
  );`);
}
