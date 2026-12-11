import { z } from "zod";
import { guideAnswers } from "./assistant-guide-content.mjs";

// Paid guide answers are served here, never bundled with the site. Only a
// customer with an active paid 12-week programme, weekly routine or customised
// plan, an active paid 4- or 12-week coaching block (not refunded, disputed or
// expired), or Josh receives them. Everyone else gets entitled: false and a
// neutral reply, and the guide text never leaves the server.
export async function hasPaidAccess(db, user) {
  if (!user) return false;
  if (user.role === "coach") return true;
  return Boolean(
    (
      await db.query(
        `SELECT 1 FROM enrolments e JOIN courses c ON c.id=e.course_id
         WHERE e.user_id=$1 AND e.active AND e.source='stripe' AND c.published AND NOT c.sample
         AND c.product IN ('programme','routine','customised') LIMIT 1`,
        [user.id],
      )
    ).rows[0] ||
    (
      await db.query(
        `SELECT 1 FROM coaching_orders WHERE user_id=$1 AND status='paid'
         AND plan IN ('four-week','twelve-week') AND confirmed_at IS NOT NULL
         AND confirmed_at + CASE plan WHEN 'four-week' THEN interval '28 days' ELSE interval '84 days' END > now()
         LIMIT 1`,
        [user.id],
      )
    ).rows[0],
  );
}

const topic = z.enum(Object.keys(guideAnswers));

export async function assistantGuideRoutes(app, { db }) {
  app.get(
    "/api/assistant/guide/:topic",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const id = topic.parse(request.params.topic);
      reply.header("Cache-Control", "private, no-store");
      if (!(await hasPaidAccess(db, request.user))) return { entitled: false };
      return { entitled: true, reply: guideAnswers[id] };
    },
  );
}
