// Wording a customer must accept before a purchase starts. To change either
// statement, add a new dated entry and point CONSENT_VERSION at it; earlier
// entries stay so that an order can always be matched to the exact words its
// customer accepted.
const versions = {
  "2026-11-12": {
    course:
      "You asked for immediate access. Your 14-day right to cancel ends once access is provided, and there are no refunds for a change of mind. Your statutory rights are not affected.",
    coaching:
      "You asked for coaching to start straight away. If you cancel within 14 days you pay for the coaching already provided. After that there are no refunds for a change of mind. Your statutory rights are not affected.",
  },
  // Josh's per-product refund terms (4 December 2026). Coaching is unchanged
  // until the four-week coaching offer replaces the monthly subscription.
  "2026-12-09": {
    course:
      "You asked for immediate access. Your 14-day right to cancel ends once access is provided, and there are no refunds for a change of mind. Your statutory rights are not affected.",
    programme:
      "You asked for immediate access to your 12-week programme. Your 14-day right to cancel ends once you open it, and there are no refunds after that. If you were placed at the wrong level, message Josh and he will move you to the right level free of charge. Your statutory rights are not affected.",
    routine:
      "You asked for your programme PDF straight away. Your 14-day right to cancel ends once you download it, and there are no refunds after that. Your statutory rights are not affected.",
    customised:
      "You asked Josh to start preparing your personalised plan straight away. If you cancel before it is delivered, you pay for the work already done. There are no refunds once your plan PDF has been downloaded. Your statutory rights are not affected.",
    coaching:
      "You asked for coaching to start straight away. If you cancel within 14 days you pay for the coaching already provided. After that there are no refunds for a change of mind. Your statutory rights are not affected.",
  },
};
// TODO(Josh): two refund triggers are still open questions, so neither product
// can be published from Coach Studio until he answers and the wording (and the
// event the server records) is settled. Remove an entry once he has decided.
export const unsettledRefundTerms = {
  programme:
    "Josh has not yet confirmed what counts as “opened” for the 12-week programme refund rule.",
  customised:
    "Josh has not yet confirmed whether the £50 plan's no-refund rule starts when the plan PDF is downloaded or when the plan arrives in the customer's account.",
};
// Josh's coaching refund terms (4 December 2026) for the 4- and 12-week blocks.
versions["2026-12-10"] = {
  ...versions["2026-12-09"],
  coaching:
    "You asked for coaching to start straight away. You can cancel within 14 days of purchase for a refund, minus a £100 setup fee for building your personalised plan. The setup fee is non-refundable however soon you cancel: you get £100 back on the 4-week block (£200) or £400 back on the 12-week block (£500). After 14 days there are no refunds, but Josh will always work with you to fix any problems. Josh handles all refund requests himself. Your statutory rights are not affected.",
};
// Josh (plan-builder answer 11, 12 Dec 2026): customers are 13 or over, and
// under-18s need a parent's or guardian's permission. Each statement now
// records that confirmation; the earlier wording is otherwise unchanged.
export const ageStatement =
  "You confirmed you are 18 or over, or aged 13–17 with a parent's or guardian's permission.";
versions["2026-12-12"] = Object.fromEntries(
  Object.entries(versions["2026-12-10"]).map(([kind, text]) => [
    kind,
    `${text} ${ageStatement}`,
  ]),
);
export const CONSENT_VERSION = "2026-12-12";
export const productKinds = ["course", "programme", "routine", "customised"];
export const purchaseNotices = versions[CONSENT_VERSION];
export const noticeFor = (version, kind) =>
  versions[version]?.[kind] ??
  (() => {
    throw new Error("Unknown purchase consent version.");
  })();
export function requireConsent(body, fail) {
  if (body?.consent !== true)
    fail(400, "Confirm the purchase terms before continuing to payment.");
}
