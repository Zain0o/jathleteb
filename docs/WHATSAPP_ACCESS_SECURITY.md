# Payment-confirmed private coaching access

WhatsApp is a separate paid online coaching benefit. Course purchases, course enrolments (including courses with a `coaching` flag), free sample workspaces, coach roles, browser flags and Checkout return URLs never grant WhatsApp access.

## Enforcement

- `POST /api/coaching/checkout` requires a signed-in, verified account and the existing same-origin/CSRF checks. It accepts only a plan name. Price IDs and amounts come from server configuration and Stripe: GBP 200 recurring monthly, GBP 500 one-time for 12 weeks. No free trial, coupon, credit-only invoice or client-supplied price grants access. These fixed-price restrictions are intentional; changing billing/tax/discount terms needs corresponding validation and tests.
- Coaching orders live separately from course orders, in a versioned database migration. Checkout metadata is bound to the saved order and session, not a supplied user ID. Payment confirmation comes through the existing raw-body Stripe signature verification and idempotent transactional webhook, with amount, currency, mode, account/customer and session checks.
- `POST /api/coaching/whatsapp` requires an authenticated, verified owner and a confirmed paid coaching order. It re-retrieves Checkout and the actual successful, unrefunded PaymentIntent/charge from Stripe before returning the destination. The 12-week entitlement expires 84 days after confirmation.
- Monthly coaching additionally requires a current active, unpaused subscription, the correct coaching Price, a paid invoice covering the current subscription period and its actual successful payment. An `active` subscription alone, an unpaid invoice or a manually marked-paid/zero-value invoice is insufficient. Subscription status and the latest invoice are checked at retrieval time, so renewals require a newly paid current period; trialing, past due, paused, unpaid, expired and canceled access fails closed.
- Partial/full refunds and disputes block subsequent retrieval, including events arriving before Checkout confirmation. Subscription deletion revokes the order; a delayed paid event cannot restore it. A final database check after provider reads rejects concurrent revocations. Already disclosed information cannot be recalled.
- Missing configuration or a provider outage returns an error without a destination. Responses are private/no-store, vary by Cookie/Origin, and use no-referrer. The endpoint is rate limited. The destination is not stored in localStorage, returned by the dashboard/admin/catalogue, included in payments metadata, or embedded in marketing assets.
- The account screen requests the destination only on an explicit action. Sample accounts have no reveal button. Browser-side visibility is convenience only; the API enforces every reveal request.

## Server-only setup

Set `COACHING_FOUR_WEEK_PRICE_ID` (£200 one-time, 28 days), `COACHING_TWELVE_WEEK_PRICE_ID` (£500 one-time, 84 days) and `COACHING_WHATSAPP_URL` on the persistent API host, along with Stripe credentials and its webhook signing secret. Never give the destination a `VITE_` prefix, put it in public files, send it as a query parameter, or log it. Only approved HTTPS group-invite or numeric wa.me destinations are accepted; invalid configurations fail startup. The public build guard rejects WhatsApp destination URLs and server configuration names in public text artifacts.

Once `COACHING_FOUR_WEEK_PRICE_ID` is set, new monthly subscriptions are refused (Josh's 4 December answers: £200 for 4 weeks or £500 for 12 weeks). Keep `COACHING_MONTHLY_PRICE_ID` set while any monthly subscriber remains so their access and billing portal keep working; nothing changes or cancels an existing subscription automatically.

Subscribe to the existing Checkout/payment/refund/dispute events plus `customer.subscription.deleted`. Invoice/subscription state is additionally re-read directly from Stripe for every monthly reveal; delivery does not depend on a browser returning from Checkout, or on a potentially delayed invoice webhook.

Use a Stripe sandbox and a synthetic destination for end-to-end verification before adding the real private destination. Exercise both plans, delayed payment, signature failure/replay, wrong product/amount/mode, a different signed-in user, partial/full refund, dispute, expiry, renewal, failed renewal, cancellation, provider outage and migration/restart. Test live ingress, secrets, PostgreSQL, email delivery, backups, caching and actual Stripe SDK responses on the deployed API host. No real Stripe account/payment or private WhatsApp destination is configured in the current Vercel preview. The Vercel frontend does not host the persistent API; the feature remains locked there.

## Limits and operations

This protects release through JATHLETEB. It cannot prevent an authorised recipient from copying an invitation, revoke a URL already seen, remove members from WhatsApp, prevent account sharing or make the system unhackable. Josh must independently control WhatsApp membership, verify joining users against paid clients, and remove expired/refunded users. If it is a group, use WhatsApp's approval controls and reset a leaked invitation. No WhatsApp administration setting has been changed by this implementation.

Audit the API host and protect Stripe/coaching administrator accounts before sales. Secrets must remain server-side and be rotated if exposed. Test adapter results and green CI do not certify production billing or WhatsApp settings.

## References

- [Stripe webhook verification and event ordering](https://docs.stripe.com/webhooks)
- [Stripe subscription status and invoice handling](https://docs.stripe.com/billing/subscriptions/webhooks)
- [WhatsApp group membership controls](https://faq.whatsapp.com/841426356990637/)

Weekly check-ins now use the same payment verification as private support. A free sample or a course-level coaching flag cannot send a persistent check-in to Josh. The coaching plan/purchase history and Customer Portal flow are available in the learning interface; actual provider accounts and a deployed API remain required.
