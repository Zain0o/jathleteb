import { readFileSync } from "node:fs";

// Josh's technique videos (30 Nov 2026 Drive folder), mapped to the exercise
// names used in the programmes. Files are private: they are stored like all
// other media and only play through an authorised playback lease.
const file = JSON.parse(
  readFileSync(new URL("./exercise-videos.json", import.meta.url), "utf8"),
);
export const exerciseVideoMap = Object.freeze(file.videos);
const slugByExercise = new Map(
  Object.entries(exerciseVideoMap).flatMap(([slug, v]) =>
    v.exercises.map((name) => [name, slug]),
  ),
);

// Who may watch: a coach, or anyone with an active paid enrolment on a
// 12-week programme, weekly routine or customised plan. Free samples and
// refunded or revoked enrolments don't qualify.
export async function canWatchExerciseVideos(db, user) {
  if (user.role === "coach") return true;
  return Boolean(
    (
      await db.query(
        `SELECT 1 FROM enrolments e JOIN courses c ON c.id=e.course_id
         WHERE e.user_id=$1 AND e.active AND e.source='stripe' AND c.published AND NOT c.sample
         AND c.product IN ('programme','routine','customised') LIMIT 1`,
        [user.id],
      )
    ).rows[0],
  );
}

// Exercise name -> media id for the rows of one programme. Call only after
// access to that programme has been checked.
export async function videosForProgramme(db, programme) {
  if (!programme) return {};
  const names = new Set(
    programme.phases.flatMap((phase) =>
      phase.days.flatMap((day) =>
        day.sections.flatMap((section) => section.rows.map((r) => r.name)),
      ),
    ),
  );
  const { rows } = await db.query("SELECT slug,media_id FROM exercise_videos");
  const media = new Map(rows.map((r) => [r.slug, r.media_id]));
  const result = {};
  for (const name of names) {
    const id = media.get(slugByExercise.get(name));
    if (id) result[name] = id;
  }
  return result;
}

export const isExerciseVideo = async (db, mediaId) =>
  Boolean(
    (
      await db.query("SELECT 1 FROM exercise_videos WHERE media_id=$1", [
        mediaId,
      ])
    ).rows[0],
  );
