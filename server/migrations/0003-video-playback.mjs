export async function migrateVideoPlayback(db) {
  await db.query(`CREATE TABLE video_playback (
    user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    session_hash text NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
    media_id text NOT NULL REFERENCES media(id) ON DELETE CASCADE,
    token_hash text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL
  )`);
}
