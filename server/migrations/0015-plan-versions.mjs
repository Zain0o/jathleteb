// Keeps every plan version Josh sends, so coaching clients can receive updated
// versions while each delivered version stays unchanged, and adds the customer
// message Josh approves together with the plan.
export async function migratePlanVersions(db) {
  await db.query(
    "ALTER TABLE plan_reviews ADD COLUMN message text NOT NULL DEFAULT ''",
  );
  await db.query(`CREATE TABLE plan_deliveries (
    id text PRIMARY KEY,
    review_id text NOT NULL REFERENCES plan_reviews(id) ON DELETE CASCADE,
    version integer NOT NULL CHECK (version > 0),
    body text NOT NULL,
    message text NOT NULL DEFAULT '',
    sent_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (review_id, version)
  )`);
  // Plans already sent become version 1.
  await db.query(
    "INSERT INTO plan_deliveries(id,review_id,version,body,sent_at) SELECT gen_random_uuid()::text,id,1,body,sent_at FROM plan_reviews WHERE sent_at IS NOT NULL",
  );
}
