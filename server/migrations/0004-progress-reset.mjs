export async function migrateProgressReset(db) {
  await db.query(
    "ALTER TABLE users ADD COLUMN progress_revision integer NOT NULL DEFAULT 0 CHECK(progress_revision >= 0)",
  );
}
