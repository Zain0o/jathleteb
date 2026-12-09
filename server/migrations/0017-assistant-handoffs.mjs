// Questions the site assistant may not answer (refunds, plan changes, coaching
// decisions, injuries, anything unclear) wait here for Josh in the Coach Studio.
export async function migrateAssistantHandoffs(db) {
  await db.query(`CREATE TABLE assistant_handoffs (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    topic text NOT NULL,
    message text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    resolved_by text REFERENCES users(id) ON DELETE SET NULL
  )`);
  await db.query(
    "CREATE INDEX assistant_handoffs_open ON assistant_handoffs(created_at) WHERE resolved_at IS NULL",
  );
}
