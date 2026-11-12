// Statements a customer ticks before starting a purchase. Keep the meaning in
// step with server/consent.mjs, which shows the same terms on the Stripe page
// and records the accepted version with the order.
export const purchaseConsent = {
  course:
    "I want access straight away. I understand that my 14-day right to cancel ends once access is provided, and that there are no refunds for a change of mind. My statutory rights are not affected.",
  coaching:
    "I want coaching to start straight away. I understand that if I cancel within 14 days I pay for the coaching already provided, and that after that there are no refunds for a change of mind. My statutory rights are not affected.",
};
