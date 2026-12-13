# Free trial, recommendations and messages to Josh

## Free trial (`/learn/trial`)

Josh's mock-up of a 12-week programme, public and without sign-in. Visitors pick a level, 3 or 5 days, and bodyweight or weighted (Beginner is bodyweight only) and get the real week drop-down → day → exercise layout.

- `GET /api/programmes/:key/trial` builds the trial **on the server** (`server/trial.mjs`). Every exercise name, set/rep prescription, rest time, session name, note and guidance text is replaced with `XXX` before it leaves the server, except the first week-1 occurrence of plain **Pull-ups**, **Dips** and **Squats**. Each open example comes from a sets × reps table where week 1 has one; otherwise it comes from a circuit or total-reps block (for example Saturday's circuit squats in the 5-day weighted versions, or Wednesday's 100 total squats for beginners). Josh may want to confirm these choices. The page blurs the `XXX` placeholders for the look; the blur hides nothing real.
- Locked exercises open a "Purchase to see" panel. The trial shows a placeholder for open examples. Only the authorised programme view receives the linked video IDs.
- The check-in area shows an example conversation. Visitors can type, but nothing is sent.
- A test checks all ten programmes: no locked name, note, focus or guidance text appears anywhere in the trial response.

## Recommendations

Josh's rule appears on the programmes page, the free trial and the training-details thank-you: the 12-week programme is a complete plan, and if the goal is getting started or following a clear plan it's all you need; for quicker, more personalised progress, online coaching is the best option, as an option that goes further, not a replacement (`src/platform/Recommendation.tsx`).

## Messages to Josh

- Customers message Josh from Account → **Message Josh**, choosing wrong level, plan change, refund or cancellation, online coaching or something else. A 12-week programme also shows **Wrong level?**, with Josh's free level-swap promise.
- Messages are stored in `support_requests` (migration `0016-support-requests`, deleted with the account) and appear in Coach Studio → **Messages**, unanswered first. Josh replies there, and the reply shows in the customer's account. Josh moves levels, changes plans and issues refunds himself; the site never does.
- Verified accounts only, 5 messages an hour. The assistant sends only the selected question to the same inbox when the customer asks to share it.
