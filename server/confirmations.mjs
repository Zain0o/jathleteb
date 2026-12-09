import { randomUUID } from "node:crypto";
import { noticeFor } from "./consent.mjs";

const money = (amount, currency) =>
  new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: (currency ?? "gbp").toUpperCase(),
  }).format(Number(amount) / 100);
const when = (value) =>
  new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/London",
  }).format(new Date(value));
const plans = {
  monthly: "Monthly online coaching (renews monthly until cancelled)",
  "four-week": "4-week online coaching (one payment)",
  "twelve-week": "12-week online coaching (one payment)",
};

const followUps = {
  course:
    "You requested immediate programme access and acknowledged the loss of the 14-day cancellation right once access is provided. Applicable cancellation rights remain until all legal requirements have been met.",
  programme:
    "You requested immediate access. Your 14-day cancellation right ends once you open the programme. If you were placed at the wrong level, message Josh and he will move you to the right level free of charge.",
  routine:
    "You requested the PDF straight away. Your 14-day cancellation right ends once you download it.",
  customised:
    "Send your training details from your account and Josh will prepare your plan. If you cancel before it is delivered you pay only for the work already done. There are no refunds once your plan PDF has been downloaded.",
  coaching:
    "You requested coaching to start straight away. Contact Josh within 14 days of purchase to cancel; refunds are the price minus the £100 setup fee. Josh handles refunds personally.",
  // Wording for coaching orders accepted before the 2026-12-10 terms.
  "coaching-legacy":
    "You requested coaching to start straight away. If you cancel within 14 days you pay only for the coaching already provided.",
};

function message(kind, row, origin) {
  const item = kind === "course" ? row.title : plans[row.plan];
  // Orders made before per-product terms recorded no kind and used "course".
  const terms = kind === "course" ? (row.consent_kind ?? "course") : kind;
  const followUp =
    terms === "coaching" && row.consent_version < "2026-12-10"
      ? followUps["coaching-legacy"]
      : followUps[terms];
  return {
    subject: "Your JATHLETEB purchase confirmation",
    text: [
      `Hi ${row.name},`,
      `This confirms your purchase from JATHLETEB.`,
      [
        `Item: ${item}`,
        `Amount paid: ${money(row.amount, row.currency)}`,
        `Order reference: ${row.id}`,
      ].join("\n"),
      `Before paying, on ${when(row.consent_at)} (UK time), you accepted these purchase terms (also shown on the payment page):`,
      `"${noticeFor(row.consent_version, terms)}"`,
      followUp,
      "This does not affect your rights if something is faulty, not as described, or not provided with reasonable care and skill.",
      `Your account: ${origin}/learn/account\nQuestions or problems: jathleteb@gmail.com`,
      "Keep this email for your records.",
    ].join("\n\n"),
  };
}

const sources = {
  course: {
    table: "orders",
    select:
      "SELECT o.id,o.amount,o.currency,o.consent_at,o.consent_version,o.consent_kind,c.title,u.email,u.name FROM orders o JOIN courses c ON c.id=o.course_id JOIN users u ON u.id=o.user_id WHERE o.id=$1",
  },
  coaching: {
    table: "coaching_orders",
    select:
      "SELECT o.id,o.amount,o.currency,o.consent_at,o.consent_version,o.plan,u.email,u.name FROM coaching_orders o JOIN users u ON u.id=o.user_id WHERE o.id=$1",
  },
};

// Claim one order at a time so a slow provider cannot outlive a batch lease.
// Store the complete provider payload before sending: retries use identical
// content and the same Resend idempotency key, even after an uncertain timeout.
export async function sendPurchaseConfirmations(
  db,
  config,
  sendNotice,
  report,
) {
  for (const [kind, { table, select }] of Object.entries(sources)) {
    for (let n = 0; n < 10; n++) {
      const token = randomUUID();
      const row = await db.transaction(async (tx) => {
        const claimed = (
          await tx.query(
            `UPDATE ${table} SET confirmation_claim=$1,confirmation_retry_at=now()+interval '5 minutes'
           WHERE id=(SELECT id FROM ${table}
             WHERE status='paid' AND user_id IS NOT NULL AND consent_at IS NOT NULL
             AND confirmation_sent_at IS NULL AND confirmation_retry_at<=now()
             ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
           RETURNING id,confirmation_payload`,
            [token],
          )
        ).rows[0];
        if (!claimed) return null;
        if (claimed.confirmation_payload) return claimed;
        const purchase = (await tx.query(select, [claimed.id])).rows[0];
        if (!purchase) return null;
        let payload;
        try {
          payload = {
            email: purchase.email,
            ...message(kind, purchase, config.origin),
          };
        } catch (error) {
          // Keep the lease/backoff even for an invalid historical record, so
          // one bad order cannot starve other customers' confirmations.
          return { ...claimed, error };
        }
        await tx.query(
          `UPDATE ${table} SET confirmation_payload=$2 WHERE id=$1`,
          [claimed.id, payload],
        );
        return { ...claimed, confirmation_payload: payload };
      });
      if (!row) break;
      if (row.error) {
        report("purchase-confirmation-failed", {
          table,
          order: row.id,
          error: row.error,
        });
        continue;
      }
      try {
        const { email, subject, text } = row.confirmation_payload;
        await sendNotice(email, subject, text, `purchase-${kind}-${row.id}`);
        await db.query(
          `UPDATE ${table} SET confirmation_sent_at=now(),confirmation_claim=NULL,confirmation_payload=NULL WHERE id=$1 AND confirmation_claim=$2`,
          [row.id, token],
        );
      } catch (error) {
        // The lease expires after five minutes, including after a process crash.
        // Do not clear it here: persistent failures must not spin in a tight loop.
        report("purchase-confirmation-failed", { table, order: row.id, error });
      }
    }
  }
}

// Webhooks only wake the worker. The independent timer retries failed mail
// after a restart or outage even if no more payment events arrive.
export function confirmationWorker(db, config, sendNotice, report) {
  let active,
    timer,
    stopped = false;
  const run = () => {
    if (stopped) return Promise.resolve();
    active ??= sendPurchaseConfirmations(db, config, sendNotice, report)
      .catch((error) =>
        report("purchase-confirmation-worker-failed", { error }),
      )
      .finally(() => {
        active = undefined;
      });
    return active;
  };
  return {
    run,
    start() {
      if (timer || stopped) return;
      void run();
      timer = setInterval(() => {
        void run();
      }, 60_000);
      timer.unref();
    },
    async stop() {
      stopped = true;
      clearInterval(timer);
      await active;
    },
  };
}
