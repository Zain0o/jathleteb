# Products and refund terms

Josh's one-off products all use the existing course checkout (Stripe Checkout, signed webhooks, refund/dispute revocation, confirmation emails). Each course row has a `product` type.

| Product                   | Course rows                              | Price (Stripe Price set in Coach Studio) | Delivery                                  | Evidence recorded (not a decision)                                                    |
| ------------------------- | ---------------------------------------- | ---------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------- |
| `programme` (12 weeks)    | ten variants, see `PROGRAMMES.md`        | £250                                     | week → day → exercise view, guide PDFs    | first programme page load or guide PDF download (TODO(Josh): what counts as “opened”) |
| `routine` (weekly PDF)    | `routine-beginner/intermediate/advanced` | £25                                      | Josh's PDF uploaded as a lesson resource  | first download of the PDF                                                             |
| `customised` (7-day plan) | `customised-plan`                        | £50                                      | Josh's reviewed plan, downloaded as a PDF | sent to account (`sent_at`) and first PDF download (`downloaded_at`) (TODO(Josh))     |
| `course` (original)       | samples and any coach-made course        | as set                                   | lessons                                   | access provided (earlier wording)                                                     |

All new rows are created **unpublished and unpriced** by migration `0013-products`. Only `course` rows can be free samples (database constraint and Coach Studio check).

## Terms and evidence

- `server/consent.mjs` version `2026-12-09` holds Josh's per-product wording from 4 December 2026 (no refunds once opened/downloaded; free level swap for a wrongly placed 12-week customer; customised work done before delivery is payable). The customer ticks the matching first-person statement (`src/platform/consent.ts`), the same terms appear on the Stripe page, and the order records `consent_version` and `consent_kind`. Earlier orders keep their original wording.
- The first open of a 12-week programme and the first download of a weekly PDF are stored on the enrolment (`first_opened_at`); the first download of a customised plan PDF is stored on the plan (`downloaded_at`). Coach Studio → Purchases shows the time. Coach previews are not recorded.
- Josh handles refunds himself in Stripe; refunds and disputes still revoke access automatically.
- **Legal check:** the wording follows Josh's answers and keeps statutory rights. Have it sanity-checked against UK consumer rules before live sales, particularly the customised-plan wording (a service made to order).

## £50 customised plan

1. The customer buys the plan, then sends training details at `/learn/training` (the payment confirmation links there).
2. Josh drafts, edits and approves in Coach Studio → Plan reviews.
3. **Send** links the plan to one confirmed, unrefunded £50 order that has not delivered another plan. Without one, sending is refused and the draft stays private.
4. The customer reads the plan in their account and downloads it as a PDF (`/api/training-intakes/:id/plan.pdf`, owner only, generated server-side).
5. Once a plan has been delivered, another customised plan can be bought.

## Before selling

Create test-mode Prices (£250, £25, £50), add them to the matching rows, upload the routine PDFs and guides, and publish. Exercise purchase, refund and dispute end to end on the hosted sandbox before switching to live keys.

## Open points for Josh

- **TODO(Josh): what counts as “opened” for the £250 12-week programme.** The server records the first programme page load (and any guide PDF download) as evidence only.
- **TODO(Josh): does the £50 no-refund rule start when the plan PDF is downloaded, or when the plan lands in the account?** Both times are recorded and shown in Coach Studio → Purchases.
- Until both are answered, Coach Studio refuses to publish `programme` and `customised` rows (`unsettledRefundTerms` in `server/consent.mjs`). Once Josh decides, update the checkout, confirmation and terms wording to match, remove the entry, and bump `CONSENT_VERSION` if any wording already accepted by a customer changes.

- **Partial refunds** (for example when a customised plan is cancelled before delivery and the work done is kept) do not change an order's status. Refund the full amount in Stripe to stop a plan being sent, or do not send it.
- **Reading versus downloading:** a delivered customised plan is shown in the customer's account as well as offered as a PDF. The terms end the refund right at the PDF download, so a customer can read the plan first. Decide whether the plan should only be available as a download.
- A new purchase of a refunded programme or PDF starts a new refund window: the earlier "opened" time is cleared.
