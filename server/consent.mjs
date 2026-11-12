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
};
export const CONSENT_VERSION = "2026-11-12";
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
