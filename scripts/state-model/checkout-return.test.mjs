import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import fc from "fast-check";
import { resolveCheckoutSession } from "../../server/account.mjs";
import {
  CHECKOUT_STATES,
  POLL_ATTEMPTS,
  applyWebhookEvent,
  classifyReturnUrl,
  createOrderWorld,
  derivePaymentReturn,
  isValidOrderId,
  parseReturnSearch,
  pollPlan,
} from "./checkout.mjs";

const SEED = 18101;
const NUM_RUNS = 120;

function runProperty(name, property) {
  console.log(
    `PROPERTY checkout-return ${name} seed=${SEED} numRuns=${NUM_RUNS}`,
  );
  fc.assert(property, { seed: SEED, numRuns: NUM_RUNS });
}

async function runAsyncProperty(name, property) {
  console.log(
    `PROPERTY checkout-return ${name} seed=${SEED} numRuns=${NUM_RUNS}`,
  );
  await fc.assert(property, { seed: SEED, numRuns: NUM_RUNS });
}

function extractServerReturnUrls() {
  const files = ["server/payments.mjs", "server/coaching.mjs"];
  const urls = [];
  for (const file of files) {
    const source = readFileSync(
      new URL(`../../${file}`, import.meta.url),
      "utf8",
    );
    const pattern = /(?:success_url|cancel_url):\s*`([^`]+)`/g;
    let match;
    while ((match = pattern.exec(source)))
      urls.push({ file, template: match[1] });
  }
  return urls;
}

test("checkout return properties: returning never grants access and only a server-paid order is confirmed", () => {
  const statuses = fc.constantFrom(
    "paid",
    "pending",
    "failed",
    "refunded",
    "disputed",
    "cancelled",
    "expired",
    "unexpected-status",
    "",
    null,
  );
  const returnCase = fc.record({
    kind: fc.constantFrom("course", "coaching", "cancelled", "none"),
    orderId: fc.oneof(
      fc.uuid(),
      fc.constantFrom(null, undefined, "", "bogus", "123", "not-a-uuid"),
      fc.string({ maxLength: 40 }),
    ),
    matched: fc.boolean(),
    status: statuses,
    slow: fc.boolean(),
    attempts: fc.integer({ min: 0, max: POLL_ATTEMPTS + 4 }),
  });
  runProperty(
    "return-access-and-confirmation",
    fc.property(returnCase, (scenario) => {
      const { kind, orderId, matched, status, slow, attempts } = scenario;
      const orders =
        matched && typeof orderId === "string" ? [{ id: orderId, status }] : [];
      const state = derivePaymentReturn({
        kind,
        orderId,
        orders,
        slow,
        attempts,
      });
      const plan = pollPlan(state);
      assert.equal(state.grantsAccess, false);
      assert.ok(Object.values(CHECKOUT_STATES).includes(state.phase));
      if (kind === "cancelled") {
        assert.equal(state.phase, CHECKOUT_STATES.cancelled);
        assert.equal(state.paid, false);
        assert.equal(plan.shouldPoll, false);
        return;
      }
      if (kind !== "course" && kind !== "coaching") {
        assert.equal(state.phase, CHECKOUT_STATES.none);
        assert.equal(state.paid, false);
        assert.equal(plan.shouldPoll, false);
        return;
      }
      if (!isValidOrderId(orderId) || !matched) {
        assert.equal(state.phase, CHECKOUT_STATES.notFound);
        assert.equal(state.paid, false);
        assert.equal(plan.shouldPoll, false);
        return;
      }
      if (status === "paid") {
        assert.equal(state.phase, CHECKOUT_STATES.confirmed);
        assert.equal(state.paid, true);
        assert.equal(state.stopped, false);
        assert.equal(plan.shouldPoll, false);
      } else if (status === "pending") {
        assert.equal(state.paid, false);
        if (slow || attempts >= POLL_ATTEMPTS) {
          assert.equal(state.phase, CHECKOUT_STATES.slow);
          assert.equal(plan.shouldPoll, false);
        } else {
          assert.equal(state.phase, CHECKOUT_STATES.waiting);
          assert.equal(plan.shouldPoll, true);
        }
      } else {
        assert.equal(state.phase, CHECKOUT_STATES.stopped);
        assert.equal(state.paid, false);
        assert.equal(state.stopped, true);
        assert.equal(plan.shouldPoll, false);
      }
    }),
  );
});

test("checkout return properties: malformed, unknown and stopped orders never wait or poll", () => {
  const malformed = fc
    .string({ maxLength: 40 })
    .filter((value) => !isValidOrderId(value));
  const stoppedStatuses = fc.constantFrom(
    "failed",
    "refunded",
    "disputed",
    "cancelled",
    "expired",
    "unexpected-status",
    "",
    null,
  );
  runProperty(
    "malformed-unknown-stopped-no-poll",
    fc.property(
      fc.constantFrom("course", "coaching"),
      fc.oneof(malformed, fc.constantFrom(null, undefined)),
      fc.uuid(),
      stoppedStatuses,
      (kind, malformedId, unknownId, status) => {
        for (const state of [
          derivePaymentReturn({
            kind,
            orderId: malformedId,
            orders: [{ id: malformedId, status: "pending" }],
          }),
          derivePaymentReturn({
            kind,
            orderId: unknownId,
            orders: [{ id: "another-order", status: "pending" }],
          }),
          derivePaymentReturn({
            kind,
            orderId: unknownId,
            orders: [{ id: unknownId, status }],
          }),
        ]) {
          assert.equal(state.paid, false);
          assert.equal(state.watching, false);
          assert.equal(state.phase !== CHECKOUT_STATES.waiting, true);
          assert.equal(state.phase !== CHECKOUT_STATES.slow, true);
          assert.equal(pollPlan(state).shouldPoll, false);
        }
        assert.equal(
          derivePaymentReturn({
            kind,
            orderId: malformedId,
            orders: [{ id: malformedId, status: "pending" }],
          }).phase,
          CHECKOUT_STATES.notFound,
        );
        assert.equal(
          derivePaymentReturn({
            kind,
            orderId: unknownId,
            orders: [{ id: unknownId, status }],
          }).phase,
          CHECKOUT_STATES.stopped,
        );
      },
    ),
  );
});

test("checkout return properties: every server success_url and cancel_url maps to a handled client state", () => {
  const templates = extractServerReturnUrls();
  assert.equal(templates.length, 4);
  assert.deepEqual(
    templates.map(({ template }) => template).sort(),
    [
      "${config.origin}/#coaching",
      "${config.origin}/learn/account?checkout=success&order=${id}",
      "${config.origin}/learn/account?coaching=confirmation-pending&order=${id}",
      "${config.origin}/learn/courses?checkout=cancelled",
    ].sort(),
  );
  runProperty(
    "server-return-urls",
    fc.property(fc.uuid(), fc.string({ maxLength: 30 }), (id, noise) => {
      const classified = [];
      for (const { template } of templates) {
        const url = template
          .replace("${config.origin}", "https://jathleteb.invalid")
          .replaceAll("${id}", id);
        const kind = classifyReturnUrl(url);
        assert.notEqual(
          kind,
          "unhandled",
          `Unhandled server return URL: ${url}`,
        );
        classified.push(kind);
        const parsed = parseReturnSearch(new URL(url).search);
        if (kind === "course") {
          assert.deepEqual(parsed, { kind: "course", orderId: id });
          const state = derivePaymentReturn({
            kind: "course",
            orderId: parsed.orderId,
            orders: [{ id, status: "pending" }],
          });
          assert.notEqual(state.phase, CHECKOUT_STATES.notFound);
        } else if (kind === "coaching") {
          assert.deepEqual(parsed, { kind: "coaching", orderId: id });
          const state = derivePaymentReturn({
            kind: "coaching",
            orderId: parsed.orderId,
            orders: [{ id, status: "pending" }],
          });
          assert.notEqual(state.phase, CHECKOUT_STATES.notFound);
        } else if (kind === "cancelled") {
          assert.equal(parsed.kind, "cancelled");
          assert.equal(
            derivePaymentReturn({ kind: parsed.kind, orderId: null }).phase,
            CHECKOUT_STATES.cancelled,
          );
        } else {
          assert.equal(kind, "coaching-cancelled");
          assert.equal(parsed.kind, "none");
          assert.equal(
            derivePaymentReturn({ kind: parsed.kind, orderId: null }).phase,
            CHECKOUT_STATES.none,
          );
        }
      }
      assert.deepEqual(classified.sort(), [
        "cancelled",
        "coaching",
        "coaching-cancelled",
        "course",
      ]);
      assert.equal(
        classifyReturnUrl(`/learn/courses?level=${encodeURIComponent(noise)}`),
        "unhandled",
      );
    }),
  );
});

test("checkout return properties: webhook events are idempotent and a late completed replay cannot reactivate refunded or disputed orders", () => {
  const step = fc.record({
    kind: fc.constantFrom(
      "completed",
      "async_succeeded",
      "refunded",
      "refund_ignored",
      "disputed",
      "expired",
      "async_failed",
    ),
    replayPrevious: fc.boolean(),
  });
  runProperty(
    "webhook-idempotency-and-replay",
    fc.property(
      fc.uuid(),
      fc.uuid(),
      fc.integer({ min: 1, max: 2_000_000_000 }),
      fc.array(step, { minLength: 1, maxLength: 8 }),
      (orderId, sessionId, createdAt, steps) => {
        const intent = `pi_test_${orderId.slice(0, 8)}`;
        const world = createOrderWorld({
          orders: {
            [orderId]: {
              id: orderId,
              userId: "u1",
              courseId: "c1",
              sessionId,
              paymentIntent: null,
              status: "pending",
            },
          },
        });
        const makeEvent = (kind, eventId) => {
          const object = {
            id: sessionId,
            payment_intent: intent,
            metadata: { orderId },
            client_reference_id: orderId,
            mode: "payment",
            amount_total: 25000,
            currency: "gbp",
            payment_status: "paid",
          };
          if (kind === "completed")
            return {
              id: eventId,
              type: "checkout.session.completed",
              created: createdAt,
              data: { object },
            };
          if (kind === "async_succeeded")
            return {
              id: eventId,
              type: "checkout.session.async_payment_succeeded",
              created: createdAt,
              data: { object },
            };
          if (kind === "refunded" || kind === "refund_ignored")
            return {
              id: eventId,
              type: "charge.refunded",
              created: createdAt,
              data: {
                object: {
                  ...object,
                  refunded: kind === "refunded",
                },
              },
            };
          if (kind === "disputed")
            return {
              id: eventId,
              type: "charge.dispute.created",
              created: createdAt,
              data: { object },
            };
          if (kind === "expired")
            return {
              id: eventId,
              type: "checkout.session.expired",
              created: createdAt,
              data: { object },
            };
          return {
            id: eventId,
            type: "checkout.session.async_payment_failed",
            created: createdAt,
            data: { object },
          };
        };
        let current = world;
        let previousEvent = null;
        for (let index = 0; index < steps.length; index++) {
          if (steps[index].replayPrevious && previousEvent) {
            const replayed = applyWebhookEvent(current, previousEvent);
            assert.deepEqual(replayed, current);
          }
          const event = makeEvent(steps[index].kind, `evt-${index}`);
          const next = applyWebhookEvent(current, event);
          assert.deepEqual(applyWebhookEvent(next, event), next);
          const orderStatus = next.orders[orderId].status;
          if (orderStatus === "refunded" || orderStatus === "disputed") {
            assert.equal(
              Object.values(next.enrolments).some((entry) => entry.active),
              false,
            );
            const late = makeEvent("completed", `late-${index}`);
            assert.notEqual(late.id, event.id);
            const afterLate = applyWebhookEvent(next, late);
            assert.equal(afterLate.orders[orderId].status, orderStatus);
            assert.equal(
              Object.values(afterLate.enrolments).some((entry) => entry.active),
              false,
            );
          } else if (orderStatus === "paid") {
            assert.equal(next.enrolments["u1:c1"]?.active, true);
            const late = makeEvent("completed", `late-${index}`);
            const afterLate = applyWebhookEvent(next, late);
            assert.equal(afterLate.orders[orderId].status, "paid");
            assert.equal(afterLate.enrolments["u1:c1"]?.active, true);
          }
          current = next;
          previousEvent = event;
        }
        if (steps.some(({ kind }) => ["refunded", "disputed"].includes(kind))) {
          const refunded = ["refunded", "disputed"].includes(
            current.orders[orderId].status,
          );
          if (refunded)
            assert.equal(
              Object.values(current.enrolments).some((entry) => entry.active),
              false,
            );
        }
      },
    ),
  );
});

function fakeStripe() {
  const sessions = new Map();
  const keys = new Map();
  const calls = [];
  let creates = 0;
  return {
    calls,
    get creates() {
      return creates;
    },
    seedSession(id) {
      const session = {
        id,
        status: "open",
        url: `https://checkout.stripe.test/${id}`,
      };
      sessions.set(id, session);
      return session;
    },
    stripe: {
      checkout: {
        sessions: {
          async retrieve(id) {
            if (!sessions.has(id))
              throw Object.assign(new Error("missing session"), {
                type: "StripeInvalidRequestError",
                statusCode: 404,
                requestId: "req_fixture",
                param: "session",
                code: "resource_missing",
              });
            return sessions.get(id);
          },
          async create(params, options) {
            calls.push({ params, options });
            if (keys.has(options.idempotencyKey))
              return keys.get(options.idempotencyKey);
            creates += 1;
            const session = {
              id: `cs_test_${creates}`,
              status: "open",
              url: `https://checkout.stripe.test/cs_test_${creates}`,
              params,
            };
            sessions.set(session.id, session);
            keys.set(options.idempotencyKey, session);
            return session;
          },
        },
      },
    },
  };
}

test("checkout return properties: account deletion reconciliation never creates a second session", async () => {
  const mode = fc.constantFrom("existing", "fresh", "stale", "missing-params");
  const order = fc.record({
    id: fc.uuid(),
    mode,
    freshAgeMs: fc.integer({ min: 0, max: 22 * 3600000 }),
    staleAgeMs: fc.integer({ min: 24 * 3600000, max: 48 * 3600000 }),
  });
  await runAsyncProperty(
    "account-deletion-reconciliation",
    fc.asyncProperty(
      fc.array(order, { minLength: 1, maxLength: 5 }),
      async (items) => {
        const fake = fakeStripe();
        let expectedCreates = 0;
        let freshIndex = 0;
        for (const item of items) {
          const ageMs =
            item.mode === "stale" ? item.staleAgeMs : item.freshAgeMs;
          const checkout = {
            id: item.id,
            session_id:
              item.mode === "existing" ? `cs_test_existing_${item.id}` : null,
            created_at: new Date(Date.now() - ageMs).toISOString(),
            checkout_params:
              item.mode === "missing-params"
                ? null
                : { mode: "payment", metadata: { orderId: item.id } },
          };
          if (item.mode === "existing") fake.seedSession(checkout.session_id);
          if (item.mode === "fresh") {
            freshIndex += 1;
            expectedCreates += 1;
            const first = await resolveCheckoutSession(fake.stripe, checkout);
            const second = await resolveCheckoutSession(fake.stripe, checkout);
            const concurrent = await Promise.all([
              resolveCheckoutSession(fake.stripe, checkout),
              resolveCheckoutSession(fake.stripe, checkout),
            ]);
            assert.equal(second.id, first.id);
            assert.equal(concurrent[0].id, concurrent[1].id);
            assert.equal(concurrent[0].id, first.id);
            assert.equal(
              fake.calls.filter(
                ({ options }) => options.idempotencyKey === item.id,
              ).length,
              4,
            );
          } else {
            const attempt = resolveCheckoutSession(fake.stripe, checkout);
            if (item.mode === "existing") {
              const resolved = await attempt;
              assert.equal(resolved.id, checkout.session_id);
            } else {
              await assert.rejects(attempt, (error) => {
                assert.equal(error.statusCode, 409);
                return true;
              });
            }
          }
        }
        assert.equal(fake.creates, expectedCreates);
        assert.equal(fake.calls.length, freshIndex * 4);
        for (const { options } of fake.calls)
          assert.equal(
            items.some((item) => options.idempotencyKey === item.id),
            true,
          );
        return true;
      },
    ),
  );
});
