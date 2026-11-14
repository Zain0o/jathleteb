export async function migrateSkillCreatedAt(db) {
  // Orders records logged on the same day. The default keeps inserts from an
  // older process valid during a rolling deployment; existing rows share it.
  await db.query(
    "ALTER TABLE skills ADD COLUMN created_at timestamptz NOT NULL DEFAULT now()",
  );
}
