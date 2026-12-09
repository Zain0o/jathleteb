// Statements a customer ticks before starting a purchase. Keep the meaning in
// step with server/consent.mjs, which shows the same terms on the Stripe page
// and records the accepted version with the order.
export const purchaseConsent = {
  course:
    "I want access straight away. I understand that my 14-day right to cancel ends once access is provided, and that there are no refunds for a change of mind. My statutory rights are not affected.",
  programme:
    "I want access to my 12-week programme straight away. I understand that my 14-day right to cancel ends once I open it and that there are no refunds after that. If I was placed at the wrong level, Josh will move me to the right level free of charge. My statutory rights are not affected.",
  routine:
    "I want my programme PDF straight away. I understand that my 14-day right to cancel ends once I download it and that there are no refunds after that. My statutory rights are not affected.",
  customised:
    "I want Josh to start preparing my personalised plan straight away. I understand that if I cancel before it is delivered I pay for the work already done, and that there are no refunds once my plan PDF has been downloaded. My statutory rights are not affected.",
  coaching:
    "I want coaching to start straight away. I understand that if I cancel within 14 days of purchase I get a refund minus a £100 setup fee for building my personalised plan, which is non-refundable however soon I cancel (£400 back on 12-week coaching, £100 back on 4-week coaching), and that after 14 days there are no refunds, though Josh will always work with me to fix any problems. My statutory rights are not affected.",
};
