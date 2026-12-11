export async function migrateAccountDeletion(db) {
  // Keep only detached transaction evidence after personal account deletion.
  for (const table of ["orders", "coaching_orders"]) {
    await db.query(
      `ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS checkout_params jsonb`,
    );
    await db.query(`ALTER TABLE ${table} ALTER COLUMN user_id DROP NOT NULL`);
    await db.query(
      `ALTER TABLE ${table} DROP CONSTRAINT ${table}_user_id_fkey`,
    );
    await db.query(
      `ALTER TABLE ${table} ADD CONSTRAINT ${table}_user_id_fkey FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL`,
    );
  }
}
