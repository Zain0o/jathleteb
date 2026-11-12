// Wording a customer must accept before a purchase starts. Bump the version
// whenever either statement changes; it is stored with each order as evidence
// of what was agreed.
export const CONSENT_VERSION = "2026-11-12";
export const purchaseNotices = {
  course:
    "You asked for immediate access. Your 14-day right to cancel ends once access is provided, and there are no refunds for a change of mind. Your statutory rights are not affected.",
  coaching:
    "You asked for coaching to start straight away. If you cancel within 14 days you pay for the coaching already provided. After that there are no refunds for a change of mind. Your statutory rights are not affected.",
};
export function requireConsent(body, fail) {
  if (body?.consent !== true)
    fail(400, "Confirm the purchase terms before continuing to payment.");
}
