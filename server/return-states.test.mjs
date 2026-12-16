import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CANCELLED_CHECKOUT_MESSAGE,
  PAYMENT_RETURN_TEXT,
  clearCheckoutParameter,
  isValidOrderId,
  paymentReturnView,
  readCancelledCheckout,
  readCheckoutSuccess,
} from "../src/platform/returnState.ts";
import {
  cataloguePrices,
  coursePrice,
  customisedPlan,
  pdfPrice,
} from "../src/data.ts";

const orderId = "123e4567-e89b-42d3-a456-426614174000";

// The server builds its Stripe return URLs inline. Reading the actual source
// makes this contract fail if a success_url or cancel_url changes to a path or
// parameter the client does not handle. No Stripe request is made.
function serverReturnUrls(file) {
  const source = readFileSync(new URL(file, import.meta.url), "utf8");
  const extract = (name) => {
    const line = source.split("\n").find((entry) => entry.includes(`${name}:`));
    assert.ok(line, `${file} must set ${name}`);
    const value = line.slice(line.indexOf("`") + 1, line.lastIndexOf("`"));
    return new URL(
      value
        .replace("${config.origin}", "https://shop.example")
        .replace("${id}", orderId),
    );
  };
  return { success: extract("success_url"), cancel: extract("cancel_url") };
}

test("course checkout return URLs match the account and cancelled states the client handles", () => {
  const { success, cancel } = serverReturnUrls("./payments.mjs");
  assert.equal(success.origin, "https://shop.example");
  assert.equal(success.pathname, "/learn/account");
  assert.deepEqual(readCheckoutSuccess(success.search), {
    kind: "course",
    orderId,
  });
  assert.equal(cancel.pathname, "/learn/courses");
  assert.equal(readCancelledCheckout(cancel.search), true);
  assert.equal(
    clearCheckoutParameter(cancel.pathname, cancel.search, "#level"),
    "/learn/courses#level",
  );
});

test("coaching checkout return URLs match the account and home anchor states", () => {
  const { success, cancel } = serverReturnUrls("./coaching.mjs");
  assert.equal(success.pathname, "/learn/account");
  assert.deepEqual(readCheckoutSuccess(success.search), {
    kind: "coaching",
    orderId,
  });
  // Coaching cancellation returns to the home page's coaching section.
  assert.equal(cancel.pathname, "/");
  assert.equal(cancel.hash, "#coaching");
  assert.equal(cancel.search, "");
});

test("return state parser accepts only the server return shapes", () => {
  assert.equal(readCheckoutSuccess("?checkout=cancelled"), null);
  assert.deepEqual(readCheckoutSuccess("?checkout=success"), {
    kind: "course",
    orderId: null,
  });
  assert.equal(
    readCheckoutSuccess("?checkout=success&order=bogus")?.orderId,
    "bogus",
  );
  assert.equal(
    readCheckoutSuccess("?coaching=confirmation-pending&order=bogus")?.kind,
    "coaching",
  );
  assert.equal(readCheckoutSuccess("?coaching=other&order=bogus"), null);
  assert.equal(
    readCancelledCheckout("?checkout=cancelled&level=beginner"),
    true,
  );
  assert.equal(readCancelledCheckout("?level=beginner"), false);
  assert.equal(
    clearCheckoutParameter(
      "/learn/courses",
      "?checkout=cancelled&level=beginner",
      "#customised-plan",
    ),
    "/learn/courses?level=beginner#customised-plan",
  );
  assert.equal(
    CANCELLED_CHECKOUT_MESSAGE,
    "Checkout cancelled. You haven't been charged.",
  );
});

test("malformed and unknown order ids are not found, never pending", () => {
  for (const kind of ["course", "coaching"]) {
    for (const id of [null, "", "bogus"]) {
      assert.equal(isValidOrderId(id), false);
      assert.equal(
        paymentReturnView({
          kind,
          orderId: id,
          found: false,
          status: undefined,
          checked: false,
          slow: false,
        }),
        "not-found",
      );
    }
    assert.equal(isValidOrderId(orderId), true);
    // While the order lookup is still running the banner does not claim pending.
    assert.equal(
      paymentReturnView({
        kind,
        orderId,
        found: false,
        status: undefined,
        checked: false,
        slow: false,
      }),
      "checking",
    );
    // Once the lookup has finished without a match the order is not found.
    assert.equal(
      paymentReturnView({
        kind,
        orderId,
        found: false,
        status: undefined,
        checked: true,
        slow: false,
      }),
      "not-found",
    );
  }
});

test("a real pending order waits, then says it is still confirming", () => {
  for (const kind of ["course", "coaching"]) {
    assert.equal(
      paymentReturnView({
        kind,
        orderId,
        found: true,
        status: "pending",
        checked: true,
        slow: false,
      }),
      "waiting",
    );
    assert.equal(
      paymentReturnView({
        kind,
        orderId,
        found: true,
        status: "pending",
        checked: true,
        slow: true,
      }),
      "still-confirming",
    );
  }
});

test("paid, failed and lookup error states stay distinct", () => {
  for (const kind of ["course", "coaching"]) {
    assert.equal(
      paymentReturnView({
        kind,
        orderId,
        found: true,
        status: "paid",
        checked: true,
        slow: true,
      }),
      "paid",
    );
    for (const status of ["failed", "refunded", "disputed"])
      assert.equal(
        paymentReturnView({
          kind,
          orderId,
          found: true,
          status,
          checked: true,
          slow: false,
        }),
        "stopped",
      );
    assert.equal(
      paymentReturnView({
        kind,
        orderId,
        found: false,
        status: undefined,
        checked: false,
        slow: false,
        lookupFailed: true,
      }),
      "lookup-error",
    );
  }
});

test("each return state maps to its customer-facing message", () => {
  const messageFor = (view) =>
    ({
      paid: PAYMENT_RETURN_TEXT.courseConfirmed,
      stopped: PAYMENT_RETURN_TEXT.stopped,
      "not-found": PAYMENT_RETURN_TEXT.notFound,
      checking: PAYMENT_RETURN_TEXT.checking,
      waiting: PAYMENT_RETURN_TEXT.waiting,
      "still-confirming": PAYMENT_RETURN_TEXT.stillConfirming,
      "lookup-error": PAYMENT_RETURN_TEXT.lookupError,
    })[view];
  assert.match(messageFor("paid"), /^Payment confirmed\./);
  assert.match(
    PAYMENT_RETURN_TEXT.coachingConfirmed,
    /^Coaching payment confirmed\./,
  );
  assert.match(
    messageFor("waiting"),
    /Waiting for Stripe to confirm your payment/,
  );
  assert.match(messageFor("still-confirming"), /Still confirming your payment/);
  assert.match(messageFor("not-found"), /Order not found/);
  assert.match(CANCELLED_CHECKOUT_MESSAGE, /^Checkout cancelled\./);
});

test("catalogue prices share the home page price constants per product", () => {
  assert.equal(cataloguePrices.course, coursePrice);
  assert.equal(cataloguePrices.programme, coursePrice);
  assert.equal(cataloguePrices.routine, pdfPrice);
  assert.equal(cataloguePrices.customised, customisedPlan.price);
  for (const price of Object.values(cataloguePrices))
    assert.ok(Number.isInteger(price) && price > 0);
});
