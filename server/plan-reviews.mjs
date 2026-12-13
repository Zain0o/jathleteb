import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { fail } from "./security.mjs";
import {
  intakeSchema,
  placementFor,
  coachingRules,
  splitFor,
  isPersonalised,
  goalGuidance,
} from "./training-policy.mjs";
import { verifyCurrentPayment } from "./coaching.mjs";
import { planPdf } from "./plan-pdf.mjs";

// Plan-builder answer 8: Josh updates a coaching plan every 4 weeks.
// TODO(Josh): his 4 Dec text says "whenever needed", so updates are never
// blocked; the due date is shown to Josh and to the customer.
export const UPDATE_CADENCE_DAYS = 28;
const nextUpdateDue = (offer, deliveredAt) =>
  offer === "coaching" && deliveredAt
    ? new Date(
        new Date(deliveredAt).getTime() + UPDATE_CADENCE_DAYS * 86400000,
      ).toISOString()
    : null;
const version = z.object({ revision: z.number().int().positive() }).strict();
const levels = z.enum(["beginner", "intermediate", "advanced"]);
const sourceFor = async (level) => {
  const source = JSON.parse(
    await readFile(
      new URL(
        `./programme-sources/${levels.parse(level)}.json`,
        import.meta.url,
      ),
      "utf8",
    ),
  );
  return `${source.title}\nSource revision: ${source.revision}\n${source.corrections.join("\n")}\n\n${source.text}`;
};
// Josh (plan-builder answer 13): a paid personalised plan is sent within 48
// hours. The questionnaire alone is not a purchase (it is also the level
// finder), so the clock starts only when a £50 order that has not delivered
// another plan, or a current coaching block, exists — at the later of the
// questionnaire and the payment — and only for the customer's latest
// personalised request. After 48 hours, or once Josh sends a late notice, the
// customer is told it is taking longer and to expect it within 48 hours. A
// time that has already passed is never shown.
const turnaroundSql = `,
      CASE i.answers->>'offer'
        WHEN 'customised' THEN (SELECT min(COALESCE(o.paid_at,o.created_at)) FROM orders o JOIN courses c ON c.id=o.course_id
          WHERE o.user_id=i.user_id AND c.product='customised' AND o.status='paid'
          AND NOT EXISTS(SELECT 1 FROM plan_reviews r WHERE r.order_id=o.id AND r.intake_id<>i.id))
        WHEN 'coaching' THEN (SELECT max(co.confirmed_at) FROM coaching_orders co
          WHERE co.user_id=i.user_id AND co.status='paid' AND (co.plan='monthly'
            OR (co.plan='four-week' AND co.confirmed_at > now()-interval '28 days')
            OR (co.plan='twelve-week' AND co.confirmed_at > now()-interval '84 days')))
      END AS paid_at,
      NOT EXISTS(SELECT 1 FROM training_intakes n WHERE n.user_id=i.user_id AND n.created_at>i.created_at
        AND n.answers->>'offer' IN ('customised','coaching')) AS latest_request`;
const HOURS_48 = 48 * 3600 * 1000;
export function turnaround(row, delivered, now = Date.now()) {
  if (
    delivered ||
    !isPersonalised(row.answers?.offer) ||
    !row.paid_at ||
    row.latest_request === false
  )
    return {};
  const start = Math.max(
    new Date(row.created_at).getTime(),
    new Date(row.paid_at).getTime(),
  );
  const due = start + HOURS_48;
  const notice = row.late_notice_at
    ? new Date(row.late_notice_at).getTime()
    : null;
  const late = notice !== null || now > due;
  const expected =
    notice !== null ? notice + HOURS_48 : late ? due + HOURS_48 : due;
  return expected > now
    ? { expected_by: new Date(expected).toISOString(), late }
    : { late: true };
}
const aiReady = (config) =>
  Boolean(
    config.groqKey &&
    config.aiFreeTierVerified &&
    config.aiDataSettingsVerified,
  );

export async function planReviewRoutes(
  app,
  { db, config, stripe, sendNotice },
) {
  app.get(
    "/api/training-intakes",
    { preHandler: app.requireUser },
    async (request) => ({
      intakes: (
        await db.query(
          `SELECT i.id,i.answers,i.placement,i.created_at,
      d.body AS plan,d.message,d.version,d.sent_at,
      CASE WHEN d.id IS NOT NULL THEN p.downloaded_at END AS downloaded_at,
      CASE WHEN d.id IS NULL AND p.sent_at IS NULL THEN i.late_notice_at END AS late_notice_at
      ${turnaroundSql}
      FROM training_intakes i LEFT JOIN plan_reviews p ON p.intake_id=i.id
      LEFT JOIN LATERAL (SELECT * FROM plan_deliveries pd WHERE pd.review_id=p.id ORDER BY pd.version DESC LIMIT 1) d ON true
      WHERE i.user_id=$1 ORDER BY i.created_at DESC LIMIT 30`,
          [request.user.id],
        )
      ).rows.map((row) => ({
        ...row,
        next_update_due: nextUpdateDue(row.answers.offer, row.sent_at),
        ...turnaround(row, Boolean(row.sent_at)),
      })),
    }),
  );
  app.post(
    "/api/training-intakes",
    {
      preHandler: app.requireUser,
      config: { rateLimit: { max: 5, timeWindow: "1 hour" } },
    },
    async (request) => {
      if (!request.user.verified)
        fail(
          403,
          "Verify your email before sending your training information.",
        );
      const answers = intakeSchema.parse(request.body);
      const placement = placementFor(answers);
      const id = randomUUID();
      await db.query(
        "INSERT INTO training_intakes(id,user_id,answers,placement) VALUES($1,$2,$3,$4)",
        [id, request.user.id, answers, placement],
      );
      return { id, placement };
    },
  );
  // The customer's own delivered plan as a PDF. The first download is recorded
  // as evidence alongside sent_at (the plan landing in the account); which of
  // the two ends the refund right is TODO(Josh).
  app.get(
    "/api/training-intakes/:id/plan.pdf",
    {
      preHandler: app.requireUser,
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
    },
    async (request, reply) => {
      const row = await db.transaction(async (tx) => {
        const found = (
          await tx.query(
            `SELECT p.id,d.body,d.sent_at,d.version,u.name,i.answers->>'offer' AS offer FROM plan_reviews p JOIN training_intakes i ON i.id=p.intake_id
            JOIN users u ON u.id=i.user_id
            JOIN LATERAL (SELECT * FROM plan_deliveries pd WHERE pd.review_id=p.id ORDER BY pd.version DESC LIMIT 1) d ON true
            WHERE i.id=$1 AND i.user_id=$2 FOR UPDATE OF p`,
            [z.string().uuid().parse(request.params.id), request.user.id],
          )
        ).rows[0];
        if (!found) fail(404, "Plan not found.");
        // A HEAD request only probes the file; it is not a download.
        if (request.method === "GET")
          await tx.query(
            "UPDATE plan_reviews SET downloaded_at=coalesce(downloaded_at,now()) WHERE id=$1",
            [found.id],
          );
        return found;
      });
      const sent = new Intl.DateTimeFormat("en-GB", {
        dateStyle: "long",
        timeZone: "Europe/London",
      }).format(new Date(row.sent_at));
      return reply
        .header("content-type", "application/pdf")
        .header("cache-control", "private, no-store")
        .header(
          "content-disposition",
          'attachment; filename="JathleteB-personal-plan.pdf"',
        )
        .send(
          planPdf({
            title: "Your JATHLETEB plan",
            subtitle: `Prepared by Josh for ${row.name} · Version ${row.version} · Sent ${sent}`,
            // Plan-builder answer 7: the £50 plan is one week, repeated.
            body:
              row.offer === "customised"
                ? `One training week: repeat it each week.\n\n${row.body}`
                : row.body,
          }),
        );
    },
  );
  app.get(
    "/api/admin/plan-reviews",
    { preHandler: app.requireCoach },
    async () => ({
      aiReady: aiReady(config),
      items: (
        await db.query(`SELECT i.id AS intake_id,i.answers,i.placement,i.created_at,i.late_notice_at,u.name,u.email,
      p.id,p.source_level,p.source_text,p.body,p.message,p.revision,p.approved_revision,p.sent_at,p.email_sent_at,
      d.version AS delivered_version,d.body AS delivered_body,d.sent_at AS delivered_at
      ${turnaroundSql}
      FROM training_intakes i JOIN users u ON u.id=i.user_id
      LEFT JOIN plan_reviews p ON p.intake_id=i.id
      LEFT JOIN LATERAL (SELECT * FROM plan_deliveries pd WHERE pd.review_id=p.id ORDER BY pd.version DESC LIMIT 1) d ON true
      ORDER BY COALESCE(i.placement->>'flag'='injury',false) DESC, i.created_at DESC LIMIT 200`)
      ).rows.map((row) => ({
        ...row,
        next_update_due: nextUpdateDue(row.answers.offer, row.delivered_at),
        ...turnaround(row, Boolean(row.delivered_at)),
        // Josh's notes for this customer's goal, shown while he reviews.
        goal_guidance: goalGuidance[row.answers.goal] ?? null,
        // Josh's day split (plan-builder answer 4) for personalised drafting.
        split: ["customised", "coaching"].includes(row.answers.offer)
          ? splitFor(Number(row.answers.days))
          : null,
      })),
    }),
  );
  // Josh's late notice: the customer is told their plan is taking longer
  // than expected and to expect it within 48 hours of this notice.
  app.post(
    "/api/admin/training-intakes/:id/late",
    { preHandler: app.requireCoach },
    async (request) => {
      z.object({})
        .strict()
        .parse(request.body ?? {});
      const updated = await db.query(
        `UPDATE training_intakes i SET late_notice_at=now() WHERE i.id=$1
        AND NOT EXISTS(SELECT 1 FROM plan_reviews p WHERE p.intake_id=i.id AND p.sent_at IS NOT NULL)
        AND NOT EXISTS(SELECT 1 FROM plan_reviews p JOIN plan_deliveries d ON d.review_id=p.id WHERE p.intake_id=i.id)
        RETURNING late_notice_at`,
        [z.string().uuid().parse(request.params.id)],
      );
      if (!updated.rows[0])
        fail(409, "This plan has already been sent or no longer exists.");
      return { lateNoticeAt: updated.rows[0].late_notice_at };
    },
  );
  app.post(
    "/api/admin/plan-reviews",
    { preHandler: app.requireCoach },
    async (request) => {
      const { intakeId, level } = z
        .object({ intakeId: z.string().uuid(), level: levels })
        .strict()
        .parse(request.body);
      const intake = (
        await db.query("SELECT * FROM training_intakes WHERE id=$1", [intakeId])
      ).rows[0];
      if (!intake) fail(404, "Training information not found.");
      if (!["customised", "coaching"].includes(intake.answers.offer))
        fail(409, "Fixed programmes do not include a personalised draft.");
      const source = await sourceFor(level);
      const id = randomUUID();
      await db.query(
        "INSERT INTO plan_reviews(id,intake_id,source_level,source_text) VALUES($1,$2,$3,$4)",
        [id, intakeId, level, source],
      );
      return { id };
    },
  );
  async function locked(tx, id, revision) {
    const row = (
      await tx.query("SELECT * FROM plan_reviews WHERE id=$1 FOR UPDATE", [id])
    ).rows[0];
    if (!row) fail(404, "Draft not found.");
    if (row.sent_at)
      fail(409, "This version has already been sent and cannot be changed.");
    if (row.revision !== revision)
      fail(409, "This draft changed. Refresh and review the latest version.");
    return row;
  }
  // Each send keeps an unchangeable copy of exactly what the customer received.
  async function deliver(tx, row) {
    await tx.query(
      `INSERT INTO plan_deliveries(id,review_id,version,body,message)
      SELECT $1,$2,coalesce(max(version),0)+1,$3,$4 FROM plan_deliveries WHERE review_id=$2`,
      [randomUUID(), row.id, row.body, row.message],
    );
  }
  // Coaching plans are updated during the block: start a new private version
  // from the one delivered. The customer keeps seeing the delivered version.
  app.post(
    "/api/admin/plan-reviews/:id/revise",
    { preHandler: app.requireCoach },
    async (request) => {
      const b = version.parse(request.body);
      await db.transaction(async (tx) => {
        const row = (
          await tx.query(
            `SELECT p.*,i.answers FROM plan_reviews p JOIN training_intakes i ON i.id=p.intake_id WHERE p.id=$1 FOR UPDATE OF p`,
            [request.params.id],
          )
        ).rows[0];
        if (!row) fail(404, "Draft not found.");
        if (row.answers.offer !== "coaching")
          fail(
            409,
            "Only coaching plans get updated versions. A customised plan is delivered once.",
          );
        if (!row.sent_at)
          fail(409, "Send the current version before starting an update.");
        if (row.revision !== b.revision)
          fail(409, "This plan changed. Refresh and try again.");
        await tx.query(
          "UPDATE plan_reviews SET sent_at=NULL,email_sent_at=NULL,message='',revision=revision+1,approved_revision=NULL,approved_by=NULL,updated_at=now() WHERE id=$1",
          [row.id],
        );
      });
      return { ok: true };
    },
  );
  app.put(
    "/api/admin/plan-reviews/:id",
    { preHandler: app.requireCoach },
    async (request) => {
      const b = version
        .extend({
          body: z.string().trim().min(1).max(30000),
          // The customer message is approved and sent together with the plan.
          message: z.string().trim().max(3000).optional(),
        })
        .parse(request.body);
      await db.transaction(async (tx) => {
        const row = await locked(tx, request.params.id, b.revision);
        await tx.query(
          "UPDATE plan_reviews SET body=$1,message=$2,revision=revision+1,approved_revision=NULL,approved_by=NULL,updated_at=now() WHERE id=$3",
          [b.body, b.message ?? row.message, request.params.id],
        );
      });
      return { ok: true };
    },
  );
  app.post(
    "/api/admin/plan-reviews/:id/generate",
    {
      preHandler: app.requireCoach,
      config: { rateLimit: { max: 3, timeWindow: "1 minute" } },
    },
    async (request) => {
      const b = version
        .extend({ feedback: z.string().trim().max(2000) })
        .parse(request.body);
      if (!aiReady(config))
        fail(
          409,
          "AI drafting is off until the free-tier account and data settings are verified. You can edit the plan yourself.",
        );
      const row = (
        await db.query(
          `SELECT p.*,i.answers FROM plan_reviews p JOIN training_intakes i ON i.id=p.intake_id WHERE p.id=$1`,
          [request.params.id],
        )
      ).rows[0];
      if (!row || row.sent_at || row.revision !== b.revision)
        fail(409, "Refresh the draft before generating.");
      if (!row.answers.aiConsent)
        fail(409, "The customer has chosen a manual review.");
      if (row.answers.needsDiscussion)
        fail(409, "Discuss suitability with the customer before drafting.");
      // Injury answers are Josh's to review first and never go to the AI service.
      if (row.answers.injury)
        fail(
          409,
          "This customer reported an injury or something stopping them training. Review it yourself first; AI drafting is not used.",
        );
      // Fixed host/model, no tools, no paid fallback and no automatic retries.
      // The operator must verify the actual provider account is on Free.
      const response = await fetch(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.groqKey}`,
            "Content-Type": "application/json",
          },
          signal: AbortSignal.timeout(45000),
          body: JSON.stringify({
            model: "openai/gpt-oss-120b",
            temperature: 0.2,
            max_completion_tokens: 4000,
            messages: [
              { role: "system", content: coachingRules },
              {
                role: "user",
                content: JSON.stringify({
                  source: row.source_text,
                  training: row.answers,
                  split: splitFor(row.answers.days),
                  previousDraft: row.body,
                  feedback: b.feedback,
                }),
              },
            ],
          }),
        },
      );
      if (!response.ok)
        fail(
          409,
          "Drafting is unavailable or the free allowance has been reached. No paid fallback was used. Try later or edit manually.",
        );
      const body = z
        .string()
        .trim()
        .min(20)
        .max(30000)
        .parse((await response.json()).choices?.[0]?.message?.content);
      await db.transaction(async (tx) => {
        await locked(tx, row.id, b.revision);
        await tx.query(
          "UPDATE plan_reviews SET body=$1,revision=revision+1,approved_revision=NULL,approved_by=NULL,updated_at=now() WHERE id=$2",
          [body, row.id],
        );
      });
      return { ok: true };
    },
  );
  app.post(
    "/api/admin/plan-reviews/:id/approve",
    { preHandler: app.requireCoach },
    async (request) => {
      const b = version.parse(request.body);
      await db.transaction(async (tx) => {
        const row = await locked(tx, request.params.id, b.revision);
        if (!row.body.trim())
          fail(409, "Write and save a plan before approving it.");
        await tx.query(
          "UPDATE plan_reviews SET approved_revision=revision,approved_by=$1,updated_at=now() WHERE id=$2",
          [request.user.id, row.id],
        );
      });
      return { ok: true };
    },
  );
  app.post(
    "/api/admin/plan-reviews/:id/send",
    { preHandler: app.requireCoach },
    async (request) => {
      const b = version.parse(request.body);
      await db.transaction(async (tx) => {
        // Lock the customer first, matching payment revocation/account deletion.
        const target = (
          await tx.query(
            "SELECT i.user_id FROM plan_reviews p JOIN training_intakes i ON i.id=p.intake_id WHERE p.id=$1",
            [request.params.id],
          )
        ).rows[0];
        if (!target) fail(404, "Draft not found.");
        await tx.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [
          target.user_id,
        ]);
        const row = await locked(tx, request.params.id, b.revision);
        if (row.approved_revision !== row.revision)
          fail(409, "Approve this exact version before sending.");
        const intake = (
          await tx.query("SELECT answers FROM training_intakes WHERE id=$1", [
            row.intake_id,
          ])
        ).rows[0];
        if (intake.answers.offer === "customised") {
          // One confirmed £50 order pays for one delivered plan. Refunds and
          // disputes deactivate the enrolment and update the payment state.
          const order = (
            await tx.query(
              `SELECT o.id FROM orders o JOIN courses c ON c.id=o.course_id
              JOIN enrolments e ON e.user_id=o.user_id AND e.course_id=o.course_id AND e.active AND e.source='stripe'
              WHERE o.user_id=$1 AND c.product='customised' AND o.status='paid' AND o.payment_intent IS NOT NULL
              AND NOT EXISTS(SELECT 1 FROM stripe_payment_states s WHERE s.payment_intent=o.payment_intent AND s.status<>'paid')
              AND NOT EXISTS(SELECT 1 FROM plan_reviews p WHERE p.order_id=o.id)
              ORDER BY COALESCE(o.paid_at,o.created_at),o.id LIMIT 1 FOR UPDATE OF o`,
              [target.user_id],
            )
          ).rows[0];
          if (!order)
            fail(
              409,
              "A confirmed, unused £50 customised plan payment is required before sending.",
            );
          await tx.query(
            "UPDATE plan_reviews SET sent_at=now(),updated_at=now(),order_id=$2 WHERE id=$1",
            [row.id, order.id],
          );
          await deliver(tx, row);
          return;
        }
        if (intake.answers.offer !== "coaching")
          fail(409, "Only customised and coaching plans can be sent.");
        if (!stripe || !config.stripeWebhookSecret)
          fail(
            409,
            "Payment verification is not connected. This draft remains private.",
          );
        const orders = (
          await tx.query(
            "SELECT * FROM coaching_orders WHERE user_id=$1 AND status='paid' ORDER BY confirmed_at DESC LIMIT 10 FOR UPDATE",
            [target.user_id],
          )
        ).rows;
        let eligible = false;
        for (const order of orders) {
          try {
            const intent = await verifyCurrentPayment(stripe, order, config);
            const blocked = (
              await tx.query(
                "SELECT 1 FROM coaching_payment_blocks WHERE payment_intent=$1 UNION ALL SELECT 1 FROM stripe_payment_states WHERE payment_intent=$1 AND status IN ('refunded','disputed')",
                [intent],
              )
            ).rows.length;
            if (!blocked) {
              eligible = true;
              break;
            }
          } catch (error) {
            if (error.statusCode !== 403) throw error;
          }
        }
        if (!eligible)
          fail(
            409,
            "A confirmed, current coaching payment is required before sending.",
          );
        await tx.query(
          "UPDATE plan_reviews SET sent_at=now(),updated_at=now() WHERE id=$1",
          [row.id],
        );
        await deliver(tx, row);
      });
      return {
        ok: true,
        message:
          "Plan released to the customer’s account. Send the email notification separately.",
      };
    },
  );
  app.post(
    "/api/admin/plan-reviews/:id/notify",
    { preHandler: app.requireCoach },
    async (request) => {
      const b = version.parse(request.body);
      // Hold the row lock during a bounded provider call to prevent duplicate
      // concurrent notifications. The stable key covers an uncertain timeout.
      await db.transaction(async (tx) => {
        const row = (
          await tx.query(
            `SELECT p.*,u.email FROM plan_reviews p JOIN training_intakes i ON i.id=p.intake_id JOIN users u ON u.id=i.user_id WHERE p.id=$1 FOR UPDATE OF p`,
            [request.params.id],
          )
        ).rows[0];
        if (!row?.sent_at)
          fail(409, "Send the approved plan to the account first.");
        if (row.revision !== b.revision)
          fail(409, "Refresh before notifying the customer.");
        if (row.email_sent_at) return;
        if (Date.now() - new Date(row.sent_at).getTime() > 23 * 3600000)
          fail(
            409,
            "The safe email retry window has ended. Contact the customer directly.",
          );
        if (config.devMail)
          fail(409, "Email delivery is disabled in this local preview.");
        await sendNotice(
          row.email,
          "Your JATHLETEB plan is ready",
          `Josh has reviewed your plan. Sign in to view it: ${config.origin}/learn/training`,
          `plan-${row.id}-${row.revision}`,
        );
        await tx.query(
          "UPDATE plan_reviews SET email_sent_at=now() WHERE id=$1",
          [row.id],
        );
      });
      return { ok: true };
    },
  );
}
