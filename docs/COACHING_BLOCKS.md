# Coaching blocks, capacity and late notices

Implements Josh's 4 December 2026 coaching answers.

## Plans

| Plan                 | Price | Stripe Price env                | Term    | Sold to new clients |
| -------------------- | ----- | ------------------------------- | ------- | ------------------- |
| 4-week coaching      | £200  | `COACHING_FOUR_WEEK_PRICE_ID`   | 28 days | yes                 |
| 12-week coaching     | £500  | `COACHING_TWELVE_WEEK_PRICE_ID` | 84 days | yes                 |
| Monthly subscription | £200  | `COACHING_MONTHLY_PRICE_ID`     | monthly | no (legacy)         |

Both blocks are one-off payments (Stripe `one_time` Prices for exactly £200 and £500, checked on every checkout). Check-ins and private WhatsApp support need a current, Stripe-verified block, exactly as before; access ends 28 or 84 days after the payment is confirmed. Coaching shows as "connected" once the four-week and twelve-week Prices, the webhook secret and the WhatsApp destination are configured.

### Existing monthly subscribers

Nothing changes for them: their subscriptions, entitlement checks, billing portal and cancellation keep working, and `COACHING_MONTHLY_PRICE_ID` must stay configured while any are active. New monthly checkouts return 410 unless `COACHING_MONTHLY_SALES=1` is set deliberately. Josh can offer subscribers a block at renewal and cancel their subscription in the portal; no subscriber is moved automatically.

## 25-client cap and waiting list

- `COACHING_CAPACITY` (default 25) caps clients holding a place: a current 4- or 12-week block, a paid monthly subscription, or a coaching checkout started in the last 40 minutes. Coaching Checkout sessions expire after 32 minutes (Stripe's minimum is 30 from creation), so an abandoned checkout releases its place. `COACHING_CAPACITY=0` pauses sales to new clients; current clients can still renew.
- Every coaching checkout locks one row (`coaching_capacity`) before counting, so two buyers cannot take the last place (covered by a real PostgreSQL race test). A client's own orders never count against them, so current clients can always renew.
- When full, the coaching panel says there is a short wait, offers the waiting list, and points to the £50 customised plan and the 12-week programmes. Verified customers can join or leave the list. Coach Studio → Purchases lists everyone waiting; Josh contacts them himself and marks them contacted.
- In the last 7 days of a block, the client sees when it ends and a renewal prompt. Renewal uses the same plans and prices. A renewed block starts when its payment is confirmed, so renewing early overlaps the remaining days of the current block.
- Pending orders count for 40 minutes only. Coaching pays by card in practice; a delayed payment method that completes later could briefly exceed the cap.

## Coaching terms

Consent version `2026-12-10` uses Josh's coaching refund terms: within 14 days of purchase, a refund of the price minus a £100 non-refundable setup fee (£100 back on 4 weeks, £400 on 12 weeks); after 14 days no refunds, although Josh will work with the client to fix problems. Josh handles refunds himself in Stripe. Earlier coaching orders keep their original wording. **Have this wording sanity-checked:** a fixed deduction on cancellation must be justifiable as payment for the service already provided.

## Late notices

Josh does not promise an initial turnaround. From Coach Studio he can tell a customer that their plan (Plan reviews, before sending) or a check-in reply (Check-ins, before replying) is taking longer than expected. The customer sees "taking longer than expected, expect it by …" 48 hours after the notice. The notice disappears once the plan is sent or the reply saved.

## Check-ins

Every question is optional (plan-builder answer 8: "All Optional but this is recommended"); a check-in needs at least one answer. The form asks Josh's answer-8 questions (how it felt, sessions missed, form videos, recommended) plus his 4 Dec questions. Questions live in `src/platform/checkin-questions.ts`.

Coaching plans say they are updated every 4 weeks (answer 8). TODO(Josh): his 4 Dec text says "whenever needed".

### Earlier note

The check-in form asks Josh's questions: sessions completed, what improved, what felt too hard or too easy, sleep/energy/food, and questions for Josh. Answers are saved as one labelled update.

## Open questions for Josh

- **Pain or injury question:** Josh wants check-ins to ask about pain or injury. That is health information, which the privacy notice currently asks customers not to send. It is left out until Josh decides and the privacy notice and lawful basis are updated; the form tells customers to stop a painful exercise and message Josh.
- When a plan or reply should count as late (the notice is sent manually for now).
- How waiting-list contacts should be made, and whether renewal pricing differs.
- Whether 25 counts 4-week and 12-week clients together (it does now).
