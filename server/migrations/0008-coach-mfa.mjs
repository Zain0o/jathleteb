export async function migrateCoachMfa(db) {
  await db.query(`ALTER TABLE sessions
    ADD COLUMN mfa_verified boolean NOT NULL DEFAULT false,
    ADD COLUMN mfa_challenge_until timestamptz`);
  await db.query(`CREATE TABLE coach_mfa (
    user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    secret_ciphertext text,
    enabled_at timestamptz,
    pending_ciphertext text,
    pending_session text,
    pending_until timestamptz,
    last_counter bigint NOT NULL DEFAULT -1,
    recovery_hashes jsonb NOT NULL DEFAULT '[]',
    failed_attempts integer NOT NULL DEFAULT 0,
    locked_until timestamptz
  )`);
}
