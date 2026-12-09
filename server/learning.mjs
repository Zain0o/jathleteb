import { randomUUID } from "node:crypto";
import { z } from "zod";
import { fail } from "./security.mjs";
import { programmeContent, programmeSummary } from "./programmes.mjs";
import { videosForProgramme } from "./exercise-videos.mjs";
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (value) =>
      !isNaN(Date.parse(value)) &&
      value === new Date(value).toISOString().slice(0, 10),
    "Use a valid date.",
  );
export async function learningRoutes(app, { db }) {
  async function courseAccess(request, id) {
    if (request.user?.role === "coach") return;
    if (!request.user) fail(401, "Please sign in to open your course.");
    const row = (
      await db.query(
        "SELECT e.course_id FROM enrolments e JOIN courses c ON c.id=e.course_id WHERE e.user_id=$1 AND e.course_id=$2 AND e.active AND c.published AND (c.sample OR e.source='stripe')",
        [request.user.id, id],
      )
    ).rows[0];
    if (!row) fail(403, "An active enrolment is required.");
  }
  app.decorate("courseAccess", courseAccess);
  app.get("/api/courses", async (request) => {
    const rows = (
      await db.query(
        "SELECT c.id,c.title,c.level,c.description,c.image,c.sample,c.coaching,c.product,c.programme_key,(SELECT count(*)::int FROM lessons l WHERE l.course_id=c.id) AS lesson_count,CASE WHEN c.product='customised' THEN EXISTS(SELECT 1 FROM orders o WHERE o.course_id=c.id AND o.user_id=$1 AND o.status='paid' AND NOT EXISTS(SELECT 1 FROM plan_reviews p WHERE p.order_id=o.id)) ELSE EXISTS(SELECT 1 FROM enrolments e WHERE e.course_id=c.id AND e.user_id=$1 AND e.active AND (c.sample OR e.source='stripe')) END AS enrolled FROM courses c WHERE published ORDER BY CASE level WHEN 'beginner' THEN 0 WHEN 'intermediate' THEN 1 WHEN 'advanced' THEN 2 ELSE 3 END",
        [request.user?.id ?? null],
      )
    ).rows;
    return {
      courses: rows.map(({ programme_key, ...course }) => ({
        ...course,
        programme: programmeSummary(programme_key),
      })),
    };
  });
  app.post(
    "/api/courses/:id/enrol",
    { preHandler: app.requireUser },
    async (request) => {
      await db.transaction(async (tx) => {
        const course = (
          await tx.query(
            "SELECT * FROM courses WHERE id=$1 AND published AND sample FOR UPDATE",
            [request.params.id],
          )
        ).rows[0];
        if (!course)
          fail(403, "Only sample courses can be joined without payment.");
        await tx.query(
          "INSERT INTO enrolments(user_id,course_id,source) VALUES($1,$2,'sample') ON CONFLICT(user_id,course_id) DO UPDATE SET active=true,source=CASE WHEN enrolments.source='stripe' AND enrolments.active THEN 'stripe' ELSE 'sample' END,session_id=CASE WHEN enrolments.source='stripe' AND enrolments.active THEN enrolments.session_id ELSE NULL END",
          [request.user.id, course.id],
        );
      });
      return { ok: true };
    },
  );
  app.get(
    "/api/courses/:id",
    { preHandler: app.requireUser },
    async (request) => {
      await courseAccess(request, request.params.id);
      const course = (
        await db.query(
          "SELECT id,title,level,description,image,sample,product,programme_key FROM courses WHERE id=$1",
          [request.params.id],
        )
      ).rows[0];
      if (!course) fail(404, "Course not found.");
      // Access was checked above; only then is the paid programme returned.
      const { programme_key, ...details } = course;
      // Evidence only: the first time the paid programme page loads. Whether
      // this is what “opened” means for refunds is TODO(Josh).
      if (
        programme_key &&
        request.method === "GET" &&
        request.user.role !== "coach"
      )
        await db.query(
          "UPDATE enrolments SET first_opened_at=now() WHERE user_id=$1 AND course_id=$2 AND source='stripe' AND active AND first_opened_at IS NULL",
          [request.user.id, course.id],
        );
      const lessons = (
        await db.query(
          "SELECT l.*,EXISTS(SELECT 1 FROM lesson_progress p WHERE p.lesson_id=l.id AND p.user_id=$2) AS completed FROM lessons l WHERE course_id=$1 ORDER BY position",
          [course.id, request.user.id],
        )
      ).rows;
      const programme = programmeContent(programme_key);
      return {
        course: details,
        programme,
        // Exercise name -> private media id; playback still needs a lease.
        exerciseVideos: await videosForProgramme(db, programme),
        lessons,
        progressRevision: request.user.progress_revision,
      };
    },
  );
  app.put(
    "/api/lessons/:id/progress",
    { preHandler: app.requireUser },
    async (request) => {
      const { completed, progressRevision } = z
        .object({
          completed: z.boolean(),
          progressRevision: z.number().int().nonnegative().default(0),
        })
        .parse(request.body);
      const lesson = (
        await db.query("SELECT course_id FROM lessons WHERE id=$1", [
          request.params.id,
        ])
      ).rows[0];
      if (!lesson) fail(404, "Lesson not found.");
      await courseAccess(request, lesson.course_id);
      await db.transaction(async (tx) => {
        const state = (
          await tx.query(
            "SELECT progress_revision FROM users WHERE id=$1 FOR UPDATE",
            [request.user.id],
          )
        ).rows[0];
        if (!state || state.progress_revision !== progressRevision)
          fail(
            412,
            "Your progress was reset in another session. Reload this programme before saving again.",
          );
        if (completed)
          await tx.query(
            "INSERT INTO lesson_progress(user_id,lesson_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
            [request.user.id, request.params.id],
          );
        else
          await tx.query(
            "DELETE FROM lesson_progress WHERE user_id=$1 AND lesson_id=$2",
            [request.user.id, request.params.id],
          );
      });
      return { ok: true };
    },
  );
  app.post(
    "/api/progress/reset",
    { preHandler: app.requireUser },
    async (request) => {
      const body = z
        .discriminatedUnion("scope", [
          z
            .object({ scope: z.literal("all"), confirm: z.literal(true) })
            .strict(),
          z
            .object({
              scope: z.literal("course"),
              courseId: z.string().min(1).max(100),
              confirm: z.literal(true),
            })
            .strict(),
        ])
        .parse(request.body);
      if (body.scope === "course") await courseAccess(request, body.courseId);
      const progressRevision = await db.transaction(async (tx) => {
        const state = (
          await tx.query(
            "UPDATE users SET progress_revision=progress_revision+1 WHERE id=$1 RETURNING progress_revision",
            [request.user.id],
          )
        ).rows[0];
        if (body.scope === "all") {
          await tx.query("DELETE FROM lesson_progress WHERE user_id=$1", [
            request.user.id,
          ]);
          await tx.query("DELETE FROM video_playback WHERE user_id=$1", [
            request.user.id,
          ]);
        } else {
          await tx.query(
            "DELETE FROM lesson_progress WHERE user_id=$1 AND lesson_id IN (SELECT id FROM lessons WHERE course_id=$2)",
            [request.user.id, body.courseId],
          );
          await tx.query(
            "DELETE FROM video_playback WHERE user_id=$1 AND media_id IN (SELECT video_id FROM lessons WHERE course_id=$2)",
            [request.user.id, body.courseId],
          );
        }
        return state.progress_revision;
      });
      return { ok: true, progressRevision };
    },
  );
  app.get(
    "/api/dashboard",
    { preHandler: app.requireUser },
    async (request) => {
      const id = request.user.id;
      // Calendar dates are returned as YYYY-MM-DD text so neither database
      // adapter nor the server time zone can shift them by a day.
      const [courses, workouts, skills, checkins, orders] = await Promise.all([
        db.query(
          "SELECT c.id,c.title,c.image,c.level,c.sample,COALESCE((SELECT json_agg(json_build_object('id',l.id,'title',l.title,'completed',EXISTS(SELECT 1 FROM lesson_progress p WHERE p.lesson_id=l.id AND p.user_id=$1)) ORDER BY l.position) FROM lessons l WHERE l.course_id=c.id),'[]') AS outline,(SELECT count(*)::int FROM lessons l WHERE l.course_id=c.id) AS total,(SELECT count(*)::int FROM lesson_progress p JOIN lessons l ON l.id=p.lesson_id WHERE l.course_id=c.id AND p.user_id=$1) AS completed FROM enrolments e JOIN courses c ON c.id=e.course_id WHERE e.user_id=$1 AND e.active AND c.published AND c.product<>'customised' AND (c.sample OR e.source='stripe') ORDER BY e.created_at",
          [id],
        ),
        db.query(
          "SELECT id,title,to_char(day,'YYYY-MM-DD') AS day,exercises,notes FROM workouts WHERE user_id=$1 ORDER BY workouts.day DESC,created_at DESC LIMIT 200",
          [id],
        ),
        db.query(
          "SELECT id,name,value::float8 AS value,unit,to_char(day,'YYYY-MM-DD') AS day FROM skills WHERE user_id=$1 ORDER BY skills.day DESC,skills.created_at DESC,skills.id LIMIT 200",
          [id],
        ),
        db.query(
          "SELECT id,to_char(week,'YYYY-MM-DD') AS week,message,feedback,CASE WHEN replied_at IS NULL THEN late_notice_at END AS late_notice_at FROM checkins WHERE user_id=$1 ORDER BY checkins.week DESC LIMIT 100",
          [id],
        ),
        db.query(
          "SELECT o.id,o.course_id,c.title,c.product,o.amount,o.currency,o.status,o.created_at FROM orders o JOIN courses c ON c.id=o.course_id WHERE o.user_id=$1 ORDER BY o.created_at DESC LIMIT 100",
          [id],
        ),
      ]);
      return {
        courses: courses.rows,
        workouts: workouts.rows,
        skills: skills.rows,
        checkins: checkins.rows,
        orders: orders.rows,
      };
    },
  );
  const workoutSchema = z.object({
    title: z.string().trim().min(1).max(120),
    day: date,
    notes: z.string().trim().max(2000).default(""),
    exercises: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(100),
          sets: z.number().int().min(1).max(100),
          reps: z.number().int().min(0).max(1000),
        }),
      )
      .min(1)
      .max(30),
  });
  app.post(
    "/api/workouts",
    { preHandler: app.requireUser },
    async (request) => {
      const b = workoutSchema.parse(request.body);
      const id = randomUUID();
      await db.query(
        "INSERT INTO workouts(id,user_id,title,day,exercises,notes) VALUES($1,$2,$3,$4,$5,$6)",
        [
          id,
          request.user.id,
          b.title,
          b.day,
          JSON.stringify(b.exercises),
          b.notes,
        ],
      );
      return { id };
    },
  );
  app.delete(
    "/api/workouts/:id",
    { preHandler: app.requireUser },
    async (request) => {
      await db.query("DELETE FROM workouts WHERE id=$1 AND user_id=$2", [
        request.params.id,
        request.user.id,
      ]);
      return { ok: true };
    },
  );
  app.post("/api/skills", { preHandler: app.requireUser }, async (request) => {
    const b = z
      .object({
        name: z.string().trim().min(1).max(80),
        value: z.number().min(0).max(100000),
        unit: z.enum(["reps", "seconds", "kg"]),
        day: date,
      })
      .parse(request.body);
    const id = randomUUID();
    await db.query(
      "INSERT INTO skills(id,user_id,name,value,unit,day) VALUES($1,$2,$3,$4,$5,$6)",
      [id, request.user.id, b.name, b.value, b.unit, b.day],
    );
    return { id };
  });
  app.delete(
    "/api/skills/:id",
    { preHandler: app.requireUser },
    async (request) => {
      await db.query("DELETE FROM skills WHERE id=$1 AND user_id=$2", [
        request.params.id,
        request.user.id,
      ]);
      return { ok: true };
    },
  );
  app.post(
    "/api/checkins",
    { preHandler: app.requireUser },
    async (request) => {
      const b = z
        .object({ week: date, message: z.string().trim().min(10).max(5000) })
        .parse(request.body);
      await app.requirePaidCoaching(request);
      const week = new Date(b.week);
      week.setUTCDate(week.getUTCDate() - ((week.getUTCDay() + 6) % 7));
      try {
        await db.query(
          "INSERT INTO checkins(id,user_id,week,message) VALUES($1,$2,$3,$4)",
          [
            randomUUID(),
            request.user.id,
            week.toISOString().slice(0, 10),
            b.message,
          ],
        );
      } catch (error) {
        if (error.code === "23505")
          fail(409, "You have already submitted a check-in for that week.");
        throw error;
      }
      return { ok: true };
    },
  );
}
