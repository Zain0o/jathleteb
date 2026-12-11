export async function migratePurchaseConsent(db) {
  for (const table of ["orders", "coaching_orders"])
    await db.query(
      `ALTER TABLE ${table} ADD COLUMN consent_at timestamptz, ADD COLUMN consent_version text`,
    );
}
