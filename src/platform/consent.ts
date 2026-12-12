// Statements a customer ticks before starting a purchase. Keep the meaning in
// step with server/consent.mjs, which shows the same terms on the Stripe page
// and records the accepted version with the order.
const baseConsent = {
  course:
    "I want access straight away. I understand that my 14-day right to cancel ends once access is provided, and that there are no refunds for a change of mind. My statutory rights are not affected.",
  programme:
    "I want access to my 12-week programme straight away. I understand that my 14-day right to cancel ends once I open it and that there are no refunds after that. If I was placed at the wrong level, Josh will move me to the right level free of charge. My statutory rights are not affected.",
  routine:
    "I want my programme PDF straight away. I understand that my 14-day right to cancel ends once I download it and that there are no refunds after that. My statutory rights are not affected.",
  customised:
    "I want Josh to start preparing my personalised plan straight away. I understand that if I cancel before it is delivered I pay for the work already done, and that there are no refunds once my plan PDF has been downloaded. My statutory rights are not affected.",
  coaching:
    "I want coaching to start straight away. I understand that I can cancel within 14 days of purchase for a refund, minus a £100 setup fee for building my personalised plan that is non-refundable however soon I cancel (£100 back on 4 weeks, £400 back on 12 weeks), and that after 14 days there are no refunds, though Josh will always work with me to fix any problems. My statutory rights are not affected.",
};
// Josh (plan-builder answer 11): customers are 13 or over; under-18s need a
// parent's or guardian's permission. Matches the server's 2026-12-12 wording.
const ageConfirmation =
  "I am 18 or over, or aged 13–17 with a parent's or guardian's permission.";
export const purchaseConsent = Object.fromEntries(
  Object.entries(baseConsent).map(([kind, text]) => [
    kind,
    `${text} ${ageConfirmation}`,
  ]),
) as Record<keyof typeof baseConsent, string>;
