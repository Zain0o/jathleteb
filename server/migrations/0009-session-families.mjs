export async function migrateSessionFamilies(db) {
  // Nullable for rolling deployments: an older process can still issue a
  // session without this column. Its token hash acts as its initial family.
  await db.query("ALTER TABLE sessions ADD COLUMN family_id text");
  await db.query("CREATE INDEX sessions_family ON sessions(user_id,family_id)");
}
