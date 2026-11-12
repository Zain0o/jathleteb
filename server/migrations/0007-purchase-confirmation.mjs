export async function migratePurchaseConfirmation(db) {
  for (const table of ["orders", "coaching_orders"]) {
    await db.query(`ALTER TABLE ${table}
      ADD COLUMN confirmation_sent_at timestamptz,
      ADD COLUMN confirmation_claim text,
      ADD COLUMN confirmation_retry_at timestamptz NOT NULL DEFAULT now(),
      ADD COLUMN confirmation_payload jsonb`);
    await db.query(`CREATE INDEX ${table}_confirmation_pending ON ${table}(confirmation_retry_at,created_at)
      WHERE status='paid' AND user_id IS NOT NULL AND consent_at IS NOT NULL AND confirmation_sent_at IS NULL`);
  }
}
