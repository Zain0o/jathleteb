// Messages customers (or the site assistant on their behalf) send to Josh.
export async function migrateSupportRequests(db) {
  await db.query(`CREATE TABLE support_requests (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    topic text NOT NULL CHECK (topic IN ('wrong-level','plan-change','refund','coaching','question')),
    message text NOT NULL,
    source text NOT NULL CHECK (source IN ('customer','assistant')),
    reply text,
    replied_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query(
    "CREATE INDEX support_requests_user ON support_requests(user_id, created_at)",
  );
}
