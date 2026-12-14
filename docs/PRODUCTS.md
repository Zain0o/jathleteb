# Products and refund terms

Josh's one-off products all use the existing course checkout (Stripe Checkout, signed webhooks, refund/dispute revocation, confirmation emails). Each course row has a `product` type.

| Product                   | Course rows                              | Price (Stripe Price set in Coach Studio) | Delivery                                  | Evidence recorded (not a decision)                                                    |
| ------------------------- | ---------------------------------------- | ---------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------- |
| `programme` (12 weeks)    | ten variants, see `PROGRAMMES.md`        | £250                                     | week → day → exercise view, guide PDFs    | first programme page load or guide PDF download (TODO(Josh): what counts as “opened”) |
| `routine` (weekly PDF)    | `routine-beginner/intermediate/advanced` | £25                                      | Josh's PDF uploaded as a lesson resource  | first download of the PDF                                                             |
| `customised` (7-day plan) | `customised-plan`                        | £50                                      | Josh's reviewed plan, downloaded as a PDF | sent to account (`sent_at`) and first PDF download (`downloaded_at`) (TODO(Josh))     |
| `course` (original)       | samples and any coach-made course        | as set                                   | lessons                                   | access provided (earlier wording)                                                     |

Migration `0012-programme-catalogue` creates the ten programme rows. Migration `0013-products` classifies them and adds the weekly PDFs and customised plan. All start **unpublished and unpriced**. Only `course` rows can be free samples (database constraint and Coach Studio check).

## Terms and evidence

- The current consent version in `server/consent.mjs` is `2026-12-10`. It updates the [coaching terms](COACHING_BLOCKS.md#coaching-terms) and carries forward the product wording introduced in `2026-12-09` (no refunds once opened/downloaded; free level swap for a wrongly placed 12-week customer; customised work done before delivery is payable). The customer ticks the matching first-person statement (`src/platform/consent.ts`), the same terms appear on the Stripe page, and the order records `consent_version` and `consent_kind`. Earlier orders keep their original wording.
- The first programme page or guide PDF request and the first weekly PDF request are stored on the corresponding enrolment (`first_opened_at`); the first download of a customised plan PDF is stored on the plan (`downloaded_at`). Coach Studio → Purchases shows the time. Coach previews are not recorded.
- Josh handles refunds himself in Stripe; full refunds and disputes revoke course access automatically.
- **Legal check:** the wording follows Josh's answers and keeps statutory rights. Have it sanity-checked against UK consumer rules before live sales, particularly the customised-plan wording (a service made to order).

## £50 customised plan

1. The customer buys the plan, then sends training details at `/learn/training` (the payment confirmation links there).
2. Josh drafts, edits and approves in Coach Studio → Plan reviews.
3. **Send** links the plan to one paid, active customised plan order that has not delivered another plan. Without one, sending is refused and the draft stays private.
4. The customer reads the plan in their account and downloads it as a PDF (`/api/training-intakes/:id/plan.pdf`, owner only, generated server-side).
5. Once a plan has been delivered, another customised plan can be bought.

## Before selling

Create test-mode Prices (£250, £25, £50), check each amount and currency in Stripe, set their IDs in the `COURSE_PRICE_ID_*` variables below for the sandbox, and upload the routine PDFs and guides. Add the live Price IDs to the matching course rows before switching to live keys. Publish each product only after resolving its open terms below. Exercise purchase, refund and dispute end to end on the hosted sandbox before switching to live keys.

While the server uses a Stripe **test** key (`liveMode` is false), course checkout takes the Price for `programme`, `routine` and `customised` rows from the server-only `COURSE_PRICE_ID_PROGRAMME`, `COURSE_PRICE_ID_ROUTINE` and `COURSE_PRICE_ID_CUSTOM` variables, never from the row. This keeps a test key away from the live Price IDs stored in the database. If a product's variable is empty, that product is not purchasable in test mode; there is no fallback to the stored Price. With a live key, checkout uses the `price_id` stored on the matching course row, as before. Original `course` rows use their stored `price_id` in both modes. A test-mode coach can publish a programme, routine or customised product with an environment Price and no row Price; the row Price is only required before live sales.

## Open points for Josh

- **TODO(Josh): what counts as “opened” for the £250 12-week programme.** The server records whichever comes first, a request for the programme page or for a guide PDF. A request alone does not prove the download completed.
- **TODO(Josh): does the £50 no-refund rule start when the plan PDF is downloaded, or when the plan lands in the account?** Both times are recorded and shown in Coach Studio → Purchases.
- Coach Studio blocks each unresolved product independently (`unsettledRefundTerms` in `server/consent.mjs`). Once Josh decides, update the checkout, confirmation and terms wording to match, remove the entry, and bump `CONSENT_VERSION` if any wording already accepted by a customer changes.

- **Partial refunds** (for example when a customised plan is cancelled before delivery and the work done is kept) do not change an order's status. Refund the full amount in Stripe to stop a plan being sent, or do not send it.
- **Reading versus downloading:** a delivered customised plan is shown in the customer's account as well as offered as a PDF. The draft checkout wording refers to PDF download, although the customer can read the plan first. Decide whether the plan should only be available as a download.
- A new purchase of a refunded programme or PDF clears the earlier "opened" time.
