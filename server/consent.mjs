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
// Josh's coaching refund terms (4 December 2026): a £100 non-refundable setup
// fee within 14 days, no refunds after that. Sold as 4 weeks (£200) or 12
// weeks (£500). Other products keep the 2026-12-09 wording.
versions["2026-12-10"] = {
  ...versions["2026-12-09"],
  coaching:
    "You asked for coaching to start straight away. If you cancel within 14 days of purchase you get a refund minus a £100 setup fee for building your personalised plan. The setup fee is non-refundable however soon you cancel, so you get £400 back on 12-week coaching (£500) or £100 back on 4-week coaching (£200). After 14 days there are no refunds, but Josh will always work with you to fix any problems. Josh handles all refund requests himself. Your statutory rights are not affected.",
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
export const CONSENT_VERSION = "2026-12-10";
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
