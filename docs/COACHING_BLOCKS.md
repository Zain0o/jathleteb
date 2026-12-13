# Coaching blocks, capacity and late notices

Implements Josh's 4 December 2026 coaching answers and his 12 December plan-builder answers. The platform remains in preview.

## Plans

| Plan                 | Price | Stripe Price env                | Term    | Sold to new clients |
| -------------------- | ----- | ------------------------------- | ------- | ------------------- |
| 4-week coaching      | £200  | `COACHING_FOUR_WEEK_PRICE_ID`   | 28 days | yes                 |
| 12-week coaching     | £500  | `COACHING_TWELVE_WEEK_PRICE_ID` | 84 days | yes                 |
| Monthly subscription | £200  | `COACHING_MONTHLY_PRICE_ID`     | monthly | no (legacy)         |

Both blocks are one-off payments (Stripe `one_time` Prices for exactly £200 and £500, checked on every checkout). Check-ins and private WhatsApp support need a current, Stripe-verified block, exactly as before; access ends 28 or 84 days after the payment is confirmed. Coaching shows as "connected" once Stripe, the four-week and twelve-week Prices, the webhook secret and the WhatsApp destination are configured.

### Existing monthly subscribers

Nothing changes for them: their subscriptions, entitlement checks, billing portal and cancellation keep working, and `COACHING_MONTHLY_PRICE_ID` must stay configured while any are active. New monthly checkouts return 410 unless `COACHING_MONTHLY_SALES=1` is set deliberately. Josh can offer subscribers a block at renewal and cancel their subscription in the portal; no subscriber is moved automatically.

## 25-client cap and waiting list

- `COACHING_CAPACITY` (default 25) caps clients holding a place: a current 4- or 12-week block, a paid monthly subscription, or a coaching checkout started in the last 40 minutes. Coaching Checkout sessions expire after 32 minutes (Stripe's minimum is 30 from creation), so an abandoned checkout releases its place. `COACHING_CAPACITY=0` pauses sales to new clients; current clients can still renew.
- Every coaching checkout locks one row (`coaching_capacity`) before counting, so two buyers cannot take the last place (covered by a real PostgreSQL race test). A client's own orders never count against them, so current clients can always renew.
- When full, the coaching panel says there is a short wait, offers the waiting list, and points to the £50 customised plan and the 12-week programmes. Verified customers can join or leave the list. Coach Studio → Purchases lists everyone waiting; Josh contacts them himself and marks them contacted.
- In the last 7 days of a block, the client sees when it ends and a renewal prompt. Renewal uses the same plans and prices. A renewed block starts when its payment is confirmed, so renewing early overlaps the remaining days of the current block.
- Pending orders count for 40 minutes only. Coaching pays by card in practice; a delayed payment method that completes later could briefly exceed the cap.

## Coaching terms

Consent version `2026-12-12` adds confirmation that the customer is 18 or over or aged 13–17 with a parent's or guardian's permission. It retains the proposed coaching refund terms from `2026-12-10`: within 14 days of purchase, a refund of the price minus a £100 non-refundable setup fee (£100 back on 4 weeks, £400 on 12 weeks); after 14 days no refunds, although Josh will work with the client to fix problems. Josh handles refunds himself in Stripe. Earlier coaching orders keep their original wording. **Refund terms remain unsettled.** Review the proposed setup fee and the [per-product cancellation rules](PRODUCTS.md#open-points-for-josh) before sales.

## Late notices

Josh sends paid personalised plans within 48 hours (plan-builder answer 13). The questionnaire alone is not a purchase, so the clock starts only when the customer has a £50 order that hasn't delivered another plan, or a current coaching block, and runs from the later of the questionnaire and the payment, for their latest personalised request only. The customer sees "expect it by …". If 48 hours pass without a plan, the account switches to "taking longer than expected" with a time 48 hours later, and Plan reviews marks the request overdue. Once that time has passed too, no new time is shown until Josh sends the plan or a late notice. From Coach Studio he can also tell a customer that their plan (Plan reviews, before sending) or a check-in reply (Check-ins, before replying) is taking longer than expected. The customer sees "taking longer than expected, expect it by …" 48 hours after the notice. The notice disappears once the plan is sent or the reply saved.

## Check-ins

Every question is optional (plan-builder answer 8: "All Optional but this is recommended"); a check-in needs at least one answer. The form asks Josh's answer-8 questions (how it felt, sessions missed, form videos, recommended) plus his 4 Dec questions. Questions live in `src/platform/checkin-questions.ts`.

Coaching plans say they are updated every 4 weeks (answer 8). TODO(Josh): his 4 Dec text says "whenever needed".

### Earlier note

The check-in form asks Josh's questions: sessions completed, what improved, what felt too hard or too easy, sleep/energy/food, and questions for Josh. Answers are saved as one labelled update.

## Repeating a week (coaching)

Josh (4 Dec): "if someone misses a week or more, or has been ill, they repeat their last week with fewer reps and build back up. If pain or injury is the issue, lower the volume first."

- Josh decides. Coach Studio → Purchases → **Coaching clients** lists everyone on a current 4- or 12-week block with their training week. **Repeat last week** moves that client back one training week; **Undo last repeat** reverses the most recent one. Clients cannot do this themselves, and the action is in the coach audit log.
- Training week = calendar weeks since payment − weeks repeated (capped at the block length). A repeat needs a finished week to go back over, so it is refused in week 1 and can never push a client below week 1.
- The client's account (YOUR ONLINE COACHING) shows "training week X of 4/12" and, if they have repeated, that Josh has had them repeat with fewer reps. The lower reps themselves are Josh's normal plan update (**Start an updated version** in Plan reviews).
- A repeat stores no reason (migration `0019-repeat-and-retest`), so no illness or injury detail is recorded; customers are asked not to send health information.
- A repeat does **not** extend access: the block still ends 28 or 84 days after payment (see questions).

## Retest after week 12

Josh (4 Dec): "after week 12, they rest a few days and retest. If their pull-ups, dips, push-ups and muscle-ups now put most of them in the next level, they move up."

- Applies to the 12-week programme and 12-week coaching, not 4-week blocks. The customer's account shows **Retest after week 12** once they have a 12-week programme they have opened or a 12-week coaching block. It opens once week 12 is done: for coaching that is 12 weeks plus any weeks repeated after payment; for a programme (which has no start date of its own) it is 12 weeks after they first opened it. It does not depend on the block still being current.
- The customer enters the same four rep counts as the intake quiz. The server applies the quiz's rule (`levelForReps`: most answers decide, a tie goes to the lower level, zero pull-ups, dips or push-ups forces Beginner, while zero muscle-ups contributes one Beginner vote) and records the result. They can correct it until Josh marks it handled.
- Outcome: **move up** if the level is higher than their current one, **stay** otherwise (nobody moves down), or **review** when their starting level is unknown (no sent coaching plan or placement). Their current level is the programme's level, or the source level of their latest sent coaching plan.
- Coach Studio → Purchases → **Retests after week 12** lists them with the four answers. Nothing changes automatically: Josh swaps the programme (**Swap free**) or starts the next plan, then marks the retest handled.

## Questions for Josh from these two rules

- How many weeks can someone repeat? Today only the arithmetic limits it (training week never below week 1).
- Does a repeated week extend access (e.g. 12 weeks becomes 13), or does the block end on the same date? Today it ends on the same date.
- Should a client be able to ask for a repeat themselves (e.g. from their check-in), or does it stay your decision?
- "Rest a few days": how many? The retest opens as soon as week 12 is done and tells the customer to rest first; no number is enforced.
- When someone moves up after the programme, is the next level free (like the wrong-level swap) or a new purchase? And is the retest for 4-week coaching clients too?
- For a 12-week programme the site cannot see which week the customer is on, so week 12 is counted from when they first opened it. Is that acceptable?
- If the retest puts someone more than one level up (Beginner → Advanced), do they go straight there or one level at a time?
- Should the retest ask about injuries, or anything else beyond the four answers?

## Open questions for Josh

- **Pain or injury question**. The privacy notice covers optional brief injury notes at intake. Check-ins currently ask customers to avoid medical details. Confirm the handling and privacy wording with Josh before adding a separate check-in question.
- When should a check-in reply count as late? Josh sends those notices manually.
- How waiting-list contacts should be made, and whether renewal pricing differs.
- Whether 25 counts 4-week and 12-week clients together (it does now).
