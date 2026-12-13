// Leave historical payment times unknown. Existing paid orders keep their
// original deadline fallback instead of restarting the clock at migration.
export async function migrateOrderPaidAt(db) {
  // SQLite lacks ADD COLUMN IF NOT EXISTS. Store ISO timestamps as text.
  if (typeof db.prepare === "function") {
    const columns = db.prepare("PRAGMA table_info(orders)").all();
    if (!columns.some((column) => column.name === "paid_at"))
      db.exec("ALTER TABLE orders ADD COLUMN paid_at TEXT");
    return;
  }
  await db.query(
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at timestamptz",
  );
}
