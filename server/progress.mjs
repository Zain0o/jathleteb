import { randomUUID } from "node:crypto";
import { z } from "zod";
import { lockAccount } from "./account.mjs";
import { fail } from "./security.mjs";
import { levelForReps } from "./training-policy.mjs";

// Josh's 4 Dec 2026 rules for people who are partway through a block:
//  - Repeat a week: "if someone misses a week or more, or has been ill, they
//    repeat their last week with fewer reps and build back up."
//  - Next level: "after week 12, they rest a few days and retest. If their
//    pull-ups, dips, push-ups and muscle-ups now put most of them in the next
//    level, they move up."
// Josh decides both. The site records and shows the result; it never changes
// a plan, a programme or a payment by itself.
const WEEK = 7 * 86400000;
export const BLOCK_WEEKS = { "four-week": 4, "twelve-week": 12 };
const LEVELS = ["beginner", "intermediate", "advanced"];

// A confirmed coaching block that has not been refunded or disputed.
export const PAID_BLOCK = `o.status='paid' AND o.plan IN ('four-week','twelve-week') AND o.confirmed_at IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM coaching_payment_blocks b WHERE b.payment_intent=o.payment_intent)
  AND NOT EXISTS(SELECT 1 FROM stripe_payment_states p WHERE p.payment_intent=o.payment_intent AND p.status IN ('refunded','disputed'))`;
const REPEATS = `(SELECT count(*)::int FROM coaching_week_repeats r WHERE r.order_id=o.id) AS repeats`;

// Calendar weeks since payment minus the weeks Josh has had the client repeat
// is how many training weeks they have finished. Repeats do not extend access.
export function blockProgress(order, now = Date.now()) {
  const weeks = BLOCK_WEEKS[order.plan];
  const confirmed = new Date(order.confirmed_at).getTime();
  const elapsed = Math.max(0, Math.floor((now - confirmed) / WEEK));
  const finishedWeeks = Math.max(0, elapsed - order.repeats);
  const endsAt = confirmed + weeks * WEEK;
  const current = now < endsAt;
  return {
    plan: order.plan,
    weeks,
    repeats: order.repeats,
    trainingWeek: Math.min(weeks, finishedWeeks + 1),
    finished: finishedWeeks >= weeks,
    current,
    endsAt: new Date(endsAt).toISOString(),
    // A repeat needs a finished week to go back over, and cannot push the
    // client's training week below week 1.
    canRepeat: current && finishedWeeks < weeks && order.repeats + 1 <= elapsed,
    // Training weeks complete after `weeks` + repeats calendar weeks.
    retestAt: new Date(
      confirmed + (weeks + order.repeats) * WEEK,
    ).toISOString(),
  };
}

const blocksFor = async (db, userId) =>
  (
    await db.query(
      `SELECT o.id,o.plan,o.confirmed_at,${REPEATS} FROM coaching_orders o
      WHERE o.user_id=$1 AND ${PAID_BLOCK} ORDER BY o.confirmed_at DESC`,
      [userId],
    )
  ).rows;

// The customer's current one-off block, if any (shown in their account).
export async function coachingProgress(db, userId) {
  for (const order of await blocksFor(db, userId)) {
    const progress = blockProgress(order);
    if (progress.current) {
      const { canRepeat: _c, retestAt: _r, ...visible } = progress;
      return visible;
    }
  }
  return null;
}

// Coach Studio: everyone on a current block, with their training week.
export async function coachingClients(db) {
  const rows = (
    await db.query(
      `SELECT o.id,o.user_id,o.plan,o.confirmed_at,u.name,u.email,${REPEATS}
      FROM coaching_orders o JOIN users u ON u.id=o.user_id
      WHERE ${PAID_BLOCK} AND o.confirmed_at + CASE o.plan WHEN 'four-week' THEN interval '28 days' ELSE interval '84 days' END > now()
      ORDER BY o.confirmed_at LIMIT 100`,
    )
  ).rows;
  return rows.map((row) => ({
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    email: row.email,
    confirmed_at: row.confirmed_at,
    ...blockProgress(row),
  }));
}

export async function retestsForCoach(db) {
  return (
    await db.query(
      `SELECT r.id,r.source,r.from_level,r.pullups,r.dips,r.pushups,r.muscleups,r.result_level,r.outcome,r.created_at,r.handled_at,u.name,u.email
      FROM level_retests r JOIN users u ON u.id=r.user_id
      ORDER BY r.handled_at IS NOT NULL, r.created_at DESC LIMIT 100`,
    )
  ).rows;
}

// Retests the customer can see: every 12-week programme they have opened and
// their 12-week coaching block. `eligible` is false until week 12 is done.
async function retestOptions(db, userId, now = Date.now()) {
  const options = [];
  const programmes = (
    await db.query(
      `SELECT e.course_id,e.session_id,e.first_opened_at,c.title,c.level FROM enrolments e JOIN courses c ON c.id=e.course_id
      WHERE e.user_id=$1 AND e.active AND e.source='stripe' AND c.product='programme' AND NOT c.sample
      AND e.first_opened_at IS NOT NULL
      AND EXISTS(SELECT 1 FROM orders o WHERE o.user_id=e.user_id AND o.session_id=e.session_id AND o.status='paid')
      ORDER BY e.first_opened_at`,
      [userId],
    )
  ).rows;
  for (const p of programmes)
    options.push({
      key: `programme:${p.course_id}`,
      source: "programme",
      ref: p.session_id,
      title: p.title,
      level: p.level,
      // The programme has no start date of its own, so week 12 is counted
      // from the first time the customer opened it.
      eligibleAt: new Date(
        new Date(p.first_opened_at).getTime() + 12 * WEEK,
      ).toISOString(),
    });
  const blocks = (await blocksFor(db, userId)).filter(
    (o) => o.plan === "twelve-week",
  );
  if (blocks.length) {
    const level =
      (
        await db.query(
          `SELECT p.source_level AS level FROM plan_reviews p JOIN training_intakes i ON i.id=p.intake_id
          WHERE i.user_id=$1 AND i.answers->>'offer'='coaching' AND p.sent_at IS NOT NULL ORDER BY p.sent_at DESC LIMIT 1`,
          [userId],
        )
      ).rows[0]?.level ??
      (
        await db.query(
          `SELECT placement->>'level' AS level FROM training_intakes
          WHERE user_id=$1 AND answers->>'offer'='coaching' ORDER BY created_at DESC LIMIT 1`,
          [userId],
        )
      ).rows[0]?.level ??
      null;
    for (const twelve of blocks)
      options.push({
        key: `coaching:${twelve.id}`,
        source: "coaching",
        ref: twelve.id,
        title:
          blocks.length === 1
            ? "12-week online coaching"
            : `12-week online coaching (started ${new Date(twelve.confirmed_at).toISOString().slice(0, 10)})`,
        level: LEVELS.includes(level) ? level : null,
        eligibleAt: blockProgress(twelve, now).retestAt,
      });
  }
  const saved = (
    await db.query(
      "SELECT source,ref,pullups,dips,pushups,muscleups,result_level,outcome,created_at,handled_at FROM level_retests WHERE user_id=$1",
      [userId],
    )
  ).rows;
  return options.map((o) => {
    const result = saved.find((r) => r.source === o.source && r.ref === o.ref);
    return {
      ...o,
      eligible: new Date(o.eligibleAt).getTime() <= now,
      result: result
        ? {
            pullups: result.pullups,
            dips: result.dips,
            pushups: result.pushups,
            muscleups: result.muscleups,
            level: result.result_level,
            outcome: result.outcome,
            created_at: result.created_at,
            handled: Boolean(result.handled_at),
          }
        : null,
    };
  });
}

const reps = z.number().int().min(0).max(1000);
const retestBody = z
  .object({
    key: z.string().min(3).max(200),
    pullups: reps,
    dips: reps,
    pushups: reps,
    muscleups: reps,
  })
  .strict();

export async function progressRoutes(app, { db }) {
  app.get("/api/retests", { preHandler: app.requireUser }, async (request) => ({
    retests: (await retestOptions(db, request.user.id)).map(
      ({ ref: _ref, ...visible }) => visible,
    ),
  }));
  app.post(
    "/api/retests",
    {
      preHandler: app.requireUser,
      config: { rateLimit: { max: 10, timeWindow: "1 hour" } },
    },
    async (request) => {
      if (!request.user.verified)
        fail(403, "Verify your email before sending your retest.");
      const b = retestBody.parse(request.body);
      return db.transaction(async (tx) => {
        // Serialize eligibility with refunds, level swaps and account deletion.
        await lockAccount(tx, request);
        const option = (await retestOptions(tx, request.user.id)).find(
          (o) => o.key === b.key,
        );
        if (!option) fail(404, "That retest is not available to you.");
        if (!option.eligible)
          fail(
            409,
            "Your retest opens once you have finished week 12. Rest for a few days after it, then come back.",
          );

        const { level } = levelForReps(b);
        // Josh moves people up, never down. Without a known starting level
        // Josh places them himself.
        const outcome = !option.level
          ? "review"
          : LEVELS.indexOf(level) > LEVELS.indexOf(option.level)
            ? "move-up"
            : "stay";
        // The coach marks the submission ID they actually saw. A correction
        // replaces it so a stale review cannot silently close the new answers.
        const saved = await tx.query(
          `INSERT INTO level_retests(id,user_id,source,ref,from_level,pullups,dips,pushups,muscleups,result_level,outcome)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        ON CONFLICT (source,ref) DO UPDATE SET id=EXCLUDED.id,from_level=EXCLUDED.from_level,pullups=EXCLUDED.pullups,dips=EXCLUDED.dips,
        pushups=EXCLUDED.pushups,muscleups=EXCLUDED.muscleups,result_level=EXCLUDED.result_level,outcome=EXCLUDED.outcome,created_at=now()
        WHERE level_retests.handled_at IS NULL AND level_retests.user_id=EXCLUDED.user_id RETURNING id`,
          [
            randomUUID(),
            request.user.id,
            option.source,
            option.ref,
            option.level,
            b.pullups,
            b.dips,
            b.pushups,
            b.muscleups,
            level,
            outcome,
          ],
        );
        if (!saved.rows.length)
          fail(
            409,
            "Josh has already reviewed this retest. Message him if something looks wrong.",
          );
        return { level, outcome, fromLevel: option.level };
      });
    },
  );

  async function lockBlock(tx, id) {
    // A subquery in the locking statement would see the snapshot from before
    // the wait. Count repeats in a fresh statement once we own the row.
    await tx.query("SELECT id FROM coaching_orders WHERE id=$1 FOR UPDATE", [
      id,
    ]);
    const order = (
      await tx.query(
        `SELECT o.id,o.user_id,o.plan,o.confirmed_at,${REPEATS} FROM coaching_orders o
       WHERE o.id=$1 AND ${PAID_BLOCK}`,
        [id],
      )
    ).rows[0];
    if (!order?.user_id)
      fail(404, "That is not a current paid coaching block.");
    return order;
  }

  // Josh has a coaching client repeat their last week. One click per week
  // repeated; nothing about why is recorded.
  app.post(
    "/api/admin/coaching/orders/:id/repeat-week",
    { preHandler: app.requireCoach },
    async (request) => {
      z.object({})
        .strict()
        .parse(request.body ?? {});
      const id = z.string().uuid().parse(request.params.id);
      return db.transaction(async (tx) => {
        const order = await lockBlock(tx, id);
        const progress = blockProgress(order);
        if (!progress.canRepeat)
          fail(
            409,
            progress.current
              ? "There is no finished week to repeat yet."
              : "This coaching block has ended.",
          );
        await tx.query(
          "INSERT INTO coaching_week_repeats(id,order_id,user_id,coach_id) VALUES($1,$2,$3,$4)",
          [randomUUID(), order.id, order.user_id, request.user.id],
        );
        return blockProgress({ ...order, repeats: order.repeats + 1 });
      });
    },
  );
  // Undo the most recent repeat if it was a mistake.
  app.delete(
    "/api/admin/coaching/orders/:id/repeat-week",
    { preHandler: app.requireCoach },
    async (request) => {
      const id = z.string().uuid().parse(request.params.id);
      return db.transaction(async (tx) => {
        const order = await lockBlock(tx, id);
        const removed = await tx.query(
          `DELETE FROM coaching_week_repeats WHERE id=(
            SELECT id FROM coaching_week_repeats WHERE order_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1) RETURNING id`,
          [order.id],
        );
        if (!removed.rows[0]) fail(409, "No repeated week to undo.");
        return blockProgress({ ...order, repeats: order.repeats - 1 });
      });
    },
  );
  app.post(
    "/api/admin/retests/:id/handled",
    { preHandler: app.requireCoach },
    async (request) => {
      z.object({})
        .strict()
        .parse(request.body ?? {});
      const saved = await db.query(
        "UPDATE level_retests SET handled_at=COALESCE(handled_at,now()),handled_by=COALESCE(handled_by,$2) WHERE id=$1 RETURNING id",
        [z.string().uuid().parse(request.params.id), request.user.id],
      );
      if (!saved.rows[0]) fail(404, "That retest is no longer available.");
      return { ok: true };
    },
  );
}
