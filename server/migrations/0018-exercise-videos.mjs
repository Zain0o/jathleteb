// Technique videos for exercises. The file itself lives in the private media
// store like every other video; this table only says which media row is the
// video for which exercise slug (server/exercise-videos.json).
export async function migrateExerciseVideos(db) {
  await db.query(`CREATE TABLE exercise_videos (
    slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    media_id text NOT NULL UNIQUE REFERENCES media(id) ON DELETE RESTRICT,
    sha256 text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
}
