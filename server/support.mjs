import { randomUUID } from "node:crypto";
import { z } from "zod";
import { fail } from "./security.mjs";

// Messages to Josh: wrong level, plan changes, refunds and other questions.
// Josh's rule: plan changes, refunds and coaching decisions always go to him.
export const supportTopics = [
  "wrong-level",
  "plan-change",
  "refund",
  "coaching",
  "question",
];
const request = z
  .object({
    topic: z.enum(supportTopics),
    message: z.string().trim().min(5).max(2000),
  })
  .strict();

// Retrying a handoff after a lost response must not create a second ticket.
const supportBody = z.union([
  request,
  request.extend({
    source: z.literal("assistant"),
    requestId: z.string().uuid(),
  }),
]);

async function saveRequest(db, userId, body) {
  const assistant = body.source === "assistant";
  const id = assistant ? body.requestId : randomUUID();
  const params = [
    id,
    userId,
    body.topic,
    body.message,
    assistant ? "assistant" : "customer",
  ];
  const result = await db.query(
    "INSERT INTO support_requests(id,user_id,topic,message,source) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING RETURNING id",
    params,
  );
  if (
    !result.rows.length &&
    !(
      await db.query(
        "SELECT id FROM support_requests WHERE id=$1 AND user_id=$2 AND topic=$3 AND message=$4 AND source=$5",
        params,
      )
    ).rows.length
  )
    fail(409, "Please ask your question again before sending.");
  return id;
}

export async function supportRoutes(app, { db }) {
  app.get("/api/support", { preHandler: app.requireUser }, async (request) => ({
    requests: (
      await db.query(
        "SELECT id,topic,message,reply,created_at,replied_at FROM support_requests WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50",
        [request.user.id],
      )
    ).rows,
  }));
  app.post(
    "/api/support",
    {
      preHandler: app.requireUser,
      config: { rateLimit: { max: 5, timeWindow: "1 hour" } },
    },
    async (request) => {
      if (!request.user.verified)
        fail(403, "Verify your email before messaging Josh.");
      return {
        id: await saveRequest(
          db,
          request.user.id,
          supportBody.parse(request.body),
        ),
      };
    },
  );
  app.put(
    "/api/admin/support/:id",
    { preHandler: app.requireCoach },
    async (request) => {
      const { reply } = z
        .object({ reply: z.string().trim().min(1).max(3000) })
        .strict()
        .parse(request.body);
      const saved = await db.query(
        "UPDATE support_requests SET reply=$1,replied_at=now() WHERE id=$2 RETURNING id",
        [reply, z.string().uuid().parse(request.params.id)],
      );
      if (!saved.rows[0])
        fail(
          404,
          "This message is no longer available. Your reply was not saved.",
        );
      return { ok: true };
    },
  );
}
