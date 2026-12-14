import { unsettledRefundTerms } from "./consent.mjs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { fail } from "./security.mjs";
import { coachingClients, retestsForCoach } from "./progress.mjs";
import { resolveCoursePriceId } from "./course-prices.mjs";
const courseSchema = z.object({
  title: z.string().trim().min(1).max(120),
  level: z.enum(["beginner", "intermediate", "advanced", "any"]),
  description: z.string().trim().min(10).max(5000),
  image: z.enum([
    "/images/training-parallettes.webp",
    "/images/training-bars.webp",
    "/images/athlete.webp",
    "/images/course-beginner-court-1280.webp",
    "/images/course-intermediate-court-1280.webp",
    "/images/course-advanced-court-1280.webp",
  ]),
  sample: z.boolean(),
  coaching: z.boolean(),
  published: z.boolean(),
  price_id: z
    .string()
    .regex(/^price_[A-Za-z0-9]+$/)
    .nullable(),
});
const lessonSchema = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(30000),
  position: z.number().int().min(0).max(1000),
  video_id: z.string().uuid().nullable(),
  resource_id: z.string().uuid().nullable(),
});
export async function adminRoutes(app, { db, config }) {
  app.get("/api/admin", { preHandler: app.requireCoach }, async () => {
    const [
      courses,
      students,
      checkins,
      orders,
      media,
      waitlist,
      support,
      clients,
      retests,
    ] = await Promise.all([
      db.query(
        "SELECT c.*,(SELECT count(*)::int FROM enrolments e WHERE e.course_id=c.id AND e.active) AS students FROM courses c ORDER BY CASE level WHEN 'beginner' THEN 0 WHEN 'intermediate' THEN 1 ELSE 2 END,created_at DESC",
      ),
      db.query(
        "SELECT u.id,u.email,u.name,u.verified,u.created_at,(SELECT count(*)::int FROM enrolments e WHERE e.user_id=u.id AND e.active) AS courses,(SELECT count(*)::int FROM lesson_progress p WHERE p.user_id=u.id) AS completed,(SELECT count(*)::int FROM workouts w WHERE w.user_id=u.id) AS workouts FROM users u WHERE role='student' ORDER BY created_at DESC LIMIT 500",
      ),
      db.query(
        "SELECT c.id,c.user_id,to_char(c.week,'YYYY-MM-DD') AS week,c.message,c.feedback,c.replied_at,c.late_notice_at,c.created_at,u.name,u.email FROM checkins c JOIN users u ON u.id=c.user_id ORDER BY c.created_at DESC LIMIT 200",
      ),
      db.query(
        `SELECT o.*,u.name,c.title,c.product,e.first_opened_at,(SELECT p.downloaded_at FROM plan_reviews p WHERE p.order_id=o.id) AS plan_downloaded_at,(SELECT p.sent_at FROM plan_reviews p WHERE p.order_id=o.id) AS plan_sent_at,(SELECT s.to_course FROM programme_swaps s WHERE s.session_id=o.session_id ORDER BY s.created_at DESC LIMIT 1) AS current_course_id,(SELECT c2.title FROM programme_swaps s JOIN courses c2 ON c2.id=s.to_course WHERE s.session_id=o.session_id ORDER BY s.created_at DESC LIMIT 1) AS current_title
        FROM orders o JOIN users u ON u.id=o.user_id JOIN courses c ON c.id=o.course_id
        LEFT JOIN enrolments e ON e.user_id=o.user_id AND e.course_id=o.course_id AND e.session_id=o.session_id
        ORDER BY o.created_at DESC LIMIT 200`,
      ),
      db.query(
        "SELECT id,original_name,mime,size FROM media ORDER BY created_at DESC LIMIT 500",
      ),
      db.query(
        "SELECT w.user_id,w.created_at,w.contacted_at,u.name,u.email FROM coaching_waitlist w JOIN users u ON u.id=w.user_id ORDER BY w.created_at LIMIT 200",
      ),
      db.query(
        "SELECT s.id,s.topic,s.message,s.source,s.reply,s.replied_at,s.created_at,u.name,u.email FROM support_requests s JOIN users u ON u.id=s.user_id ORDER BY s.replied_at IS NOT NULL, s.created_at DESC LIMIT 200",
      ),
      coachingClients(db),
      retestsForCoach(db),
    ]);
    return {
      courses: courses.rows,
      students: students.rows,
      checkins: checkins.rows,
      orders: orders.rows,
      media: media.rows,
      waitlist: waitlist.rows,
      support: support.rows,
      coachingClients: clients,
      retests,
      limits: { mediaMaxMb: config.mediaMaxMb },
    };
  });
  function validatePublish(b, product = "course") {
    if (!b.published || b.sample || b.price_id) return;
    // In test mode an environment Price is enough to publish a product; live
    // checkout still needs the Price ID stored on the course row.
    if (resolveCoursePriceId({ product, price_id: null }, config)) return;
    fail(400, "A paid programme needs a Stripe Price ID before publication.");
  }
  app.post(
    "/api/admin/courses",
    { preHandler: app.requireCoach },
    async (request) => {
      const b = courseSchema.parse(request.body);
      validatePublish(b);
      const id = randomUUID();
      await db.query(
        "INSERT INTO courses(id,title,level,description,image,sample,coaching,published,price_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [
          id,
          b.title,
          b.level,
          b.description,
          b.image,
          b.sample,
          b.coaching,
          b.published,
          b.price_id,
        ],
      );
      return { id };
    },
  );
  app.put(
    "/api/admin/courses/:id",
    { preHandler: app.requireCoach },
    async (request) => {
      const b = courseSchema.parse(request.body);
      await db.transaction(async (tx) => {
        const previous = (
          await tx.query(
            "SELECT sample,programme_key,product FROM courses WHERE id=$1 FOR UPDATE",
            [request.params.id],
          )
        ).rows[0];
        if (!previous) fail(404, "Course not found.");
        validatePublish(b, previous.product);
        if (previous.product !== "course" && b.sample)
          fail(
            400,
            "12-week programmes, weekly PDFs and customised plans are paid products and cannot be free samples.",
          );
        if (b.published && unsettledRefundTerms[previous.product])
          fail(
            409,
            `${unsettledRefundTerms[previous.product]} This product stays unpublished until he decides.`,
          );
        await tx.query(
          "UPDATE courses SET title=$1,level=$2,description=$3,image=$4,sample=$5,coaching=$6,published=$7,price_id=$8 WHERE id=$9",
          [
            b.title,
            b.level,
            b.description,
            b.image,
            b.sample,
            b.coaching,
            b.published,
            b.price_id,
            request.params.id,
          ],
        );
        if (!b.sample) {
          await tx.query(
            "UPDATE enrolments SET active=false WHERE course_id=$1 AND source='sample'",
            [request.params.id],
          );
        }
      });
      return { ok: true };
    },
  );
  async function validateMedia(b) {
    for (const [id, mime] of [
      [b.video_id, "video/"],
      [b.resource_id, "application/pdf"],
    ])
      if (
        id &&
        !(
          await db.query("SELECT 1 FROM media WHERE id=$1 AND mime LIKE $2", [
            id,
            `${mime}%`,
          ])
        ).rows[0]
      )
        fail(400, "Choose an uploaded file with the correct media type.");
  }
  app.post(
    "/api/admin/courses/:id/lessons",
    { preHandler: app.requireCoach },
    async (request) => {
      const b = lessonSchema.parse(request.body);
      await validateMedia(b);
      const id = randomUUID();
      await db.query(
        "INSERT INTO lessons(id,course_id,title,body,position,video_id,resource_id) VALUES($1,$2,$3,$4,$5,$6,$7)",
        [
          id,
          request.params.id,
          b.title,
          b.body,
          b.position,
          b.video_id,
          b.resource_id,
        ],
      );
      return { id };
    },
  );
  app.put(
    "/api/admin/lessons/:id",
    { preHandler: app.requireCoach },
    async (request) => {
      const b = lessonSchema.parse(request.body);
      await validateMedia(b);
      await db.query(
        "UPDATE lessons SET title=$1,body=$2,position=$3,video_id=$4,resource_id=$5 WHERE id=$6",
        [
          b.title,
          b.body,
          b.position,
          b.video_id,
          b.resource_id,
          request.params.id,
        ],
      );
      return { ok: true };
    },
  );
  app.put(
    "/api/admin/checkins/:id",
    { preHandler: app.requireCoach },
    async (request) => {
      const { feedback } = z
        .object({ feedback: z.string().trim().min(1).max(5000) })
        .parse(request.body);
      const saved = await db.query(
        "UPDATE checkins SET feedback=$1,replied_at=now() WHERE id=$2 RETURNING id",
        [feedback, request.params.id],
      );
      if (!saved.rows[0])
        fail(
          404,
          "This check-in is no longer available. Your feedback was not saved.",
        );
      return { ok: true };
    },
  );
  app.post(
    "/api/admin/checkins/:id/late",
    { preHandler: app.requireCoach },
    async (request) => {
      z.object({})
        .strict()
        .parse(request.body ?? {});
      const saved = await db.query(
        "UPDATE checkins SET late_notice_at=now() WHERE id=$1 AND replied_at IS NULL RETURNING late_notice_at",
        [z.string().uuid().parse(request.params.id)],
      );
      if (!saved.rows[0])
        fail(409, "This check-in has already been answered or was removed.");
      return { lateNoticeAt: saved.rows[0].late_notice_at };
    },
  );
  app.patch(
    "/api/admin/enrolments",
    { preHandler: app.requireCoach },
    async (request) => {
      const { userId, courseId, active } = z
        .object({
          userId: z.string().uuid(),
          courseId: z.string().max(100),
          active: z.boolean(),
        })
        .parse(request.body);
      await db.transaction(async (tx) => {
        // Match refund/deletion locking before inspecting or changing access.
        await tx.query("SELECT id FROM users WHERE id=$1 FOR UPDATE NOWAIT", [
          userId,
        ]);
        const enrolment = (
          await tx.query(
            "SELECT e.source,e.session_id,c.sample FROM enrolments e JOIN courses c ON c.id=e.course_id WHERE e.user_id=$1 AND e.course_id=$2",
            [userId, courseId],
          )
        ).rows[0];
        if (
          !enrolment ||
          (active && !enrolment.sample && enrolment.source !== "stripe")
        )
          fail(
            404,
            "That student does not have an enrolment for this programme.",
          );
        if (
          active &&
          enrolment.source === "stripe" &&
          !(
            await tx.query(
              // By session: a level swap keeps the original order's session.
              "SELECT 1 FROM orders WHERE user_id=$1 AND session_id=$2 AND status='paid'",
              [userId, enrolment.session_id],
            )
          ).rows[0]
        )
          fail(
            409,
            "This purchase no longer grants access. A confirmed paid purchase is required to resume it.",
          );
        // Resuming an enrolment never changes payment evidence or its source.
        await tx.query(
          "UPDATE enrolments SET active=$1 WHERE user_id=$2 AND course_id=$3",
          [active, userId, courseId],
        );
      });
      return { ok: true };
    },
  );
  // Josh's free swap to the right level (4 Dec 2026): he moves a paid
  // 12-week programme customer to another programme at no charge. Josh does
  // this himself after the customer messages him; nothing is automatic.
  app.post(
    "/api/admin/programme-swaps",
    { preHandler: app.requireCoach },
    async (request) => {
      const { userId, fromCourseId, toCourseId } = z
        .object({
          userId: z.string().uuid(),
          fromCourseId: z.string().max(100),
          toCourseId: z.string().max(100),
        })
        .strict()
        .parse(request.body);
      if (fromCourseId === toCourseId)
        fail(400, "Choose a different programme to swap to.");
      await db.transaction(async (tx) => {
        // Match refund/deletion locking before changing access.
        await tx.query("SELECT id FROM users WHERE id=$1 FOR UPDATE NOWAIT", [
          userId,
        ]);
        const from = (
          await tx.query(
            `SELECT e.session_id,e.first_opened_at FROM enrolments e JOIN courses c ON c.id=e.course_id
            WHERE e.user_id=$1 AND e.course_id=$2 AND e.active AND e.source='stripe' AND c.product='programme'
            FOR UPDATE OF e`,
            [userId, fromCourseId],
          )
        ).rows[0];
        if (!from)
          fail(
            404,
            "That customer has no active paid 12-week programme to swap from.",
          );
        // The paid order must still be paid: a refund or dispute ends the swap right.
        if (
          !(
            await tx.query(
              "SELECT 1 FROM orders WHERE user_id=$1 AND session_id=$2 AND status='paid'",
              [userId, from.session_id],
            )
          ).rows[0]
        )
          fail(409, "This purchase no longer grants access.");
        const target = (
          await tx.query(
            "SELECT 1 FROM courses WHERE id=$1 AND product='programme' AND published AND NOT sample",
            [toCourseId],
          )
        ).rows[0];
        if (!target)
          fail(400, "Choose a published 12-week programme to swap to.");
        if (
          (
            await tx.query(
              "SELECT 1 FROM enrolments WHERE user_id=$1 AND course_id=$2",
              [userId, toCourseId],
            )
          ).rows[0]
        )
          fail(409, "That customer already has this programme.");
        // The same payment now covers the new programme only. The enrolment
        // keeps its payment session and first-open evidence.
        await tx.query(
          "UPDATE enrolments SET course_id=$3 WHERE user_id=$1 AND course_id=$2",
          [userId, fromCourseId, toCourseId],
        );
        await tx.query(
          "INSERT INTO programme_swaps(id,user_id,from_course,to_course,session_id,coach_id) VALUES($1,$2,$3,$4,$5,$6)",
          [
            randomUUID(),
            userId,
            fromCourseId,
            toCourseId,
            from.session_id,
            request.user.id,
          ],
        );
      });
      return { ok: true };
    },
  );
}
