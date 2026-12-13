# Coaching intake and plan review

Implemented from Josh's questionnaire and follow-up answers on 4 and 12 December 2026. This is the first integrated delivery slice, not a claim that the entire package catalogue is ready to sell.

## Available now

- Signed-in, email-verified customers submit their age range (13 and over only; 13–17 must confirm a parent's or guardian's agreement — Josh, answer 11), experience, available days, four rep counts, whether they want weighted calisthenics, any current injury or reason they cannot train (with an optional short note), package interest and whether they want to discuss suitability at `/learn/training`. Only the £50 customised plan and online coaching ask for a goal: Endurance, Strength or Build muscle / look. Equipment is no longer asked (Josh: customers need the kit, no swaps); older requests that contain it still load and an old client that still sends it is accepted. Programmes link to this page. Submission is not a purchase or reservation.
- Placement uses Josh's rep thresholds, most votes and the lower level on a tie. A customer who cannot do one pull-up, dip or push-up is placed in Beginner with the easier options from Josh's Beginner guide (band or slow lowers, band or bench dips, hands-raised push-ups) and a gentle pointer to the £50 plan or coaching. An injury or pain answer flags the request for Josh to review first and blocks AI drafting; unclear answers and the discussion checkbox still need review. Weighted programmes need 10 clean pull-ups, 15 dips and 20 squats (Josh's screenshot cut off the squat word). Muscle-ups follow Josh's confirmed table (5 December): 0 is Beginner, 1–5 Intermediate, 6+ Advanced, so zero muscle-ups no longer needs review.
- Coach Studio → Plan reviews shows requests and private drafts. Only customised and coaching requests can have drafts; fixed PDF and 12-week programme requests cannot.
- Josh selects a source level after reviewing the answers. Source snapshots come from Josh's final £25 weekly PDFs (6 December 2026); the intermediate Monday dips (5 × 15–20) are now correct in the PDF itself, so no override is applied. The ten 12-week programmes are delivered separately as paid course content (see [12-week programmes](PROGRAMMES.md)).
- Manual edits and AI revisions increment the draft revision and clear approval. Stale writes and approvals fail. Sending requires approval of that exact version. For coaching, the server also verifies the customer’s current coaching entitlement with Stripe.
- A customised (£50) plan can be sent only against a paid, active customised plan order that has not already delivered a plan; each order delivers exactly one plan (see [products](PRODUCTS.md)). Customers download a delivered plan as a PDF, and the first download is recorded.
- Josh reviews the draft side by side with its starting point: the original programme for a first version, or the last sent version for an update. Changed lines are highlighted. He also writes (or starts from a standard) message to the customer; editing the plan or the message clears approval, and approving never sends anything.
- Coaching plans get follow-on versions: after a version is sent, **Start an updated version** opens a private draft from it. The customer keeps seeing the last sent version until Josh approves and sends the update. Every sent version and its message is kept unchanged in `plan_deliveries` (migration `0015-plan-versions`); the account and PDF show the latest. Customised (£50) plans are delivered once and cannot be revised.
- Sending publishes an immutable plan version in that customer's account. A separate email button sends a sign-in link, not private plan content. Notification retries use a stable provider idempotency key, stop after 23 hours and never claim delivery in local dev-mail mode. No automatic email is triggered by approval.
- Requests and drafts cascade on account deletion. Coach routes use existing role, MFA, CSRF and audit controls. Customers never receive unpublished draft bodies or source snapshots.

Coaching blocks, the 25-client cap, the waiting list, late notices and check-in questions are described in [coaching blocks](COACHING_BLOCKS.md).

## Josh's plan-builder answers in use (12 Dec 2026)

- **Goals** (personalised plans only): Strength uses higher bodyweight rep ranges relative to the max (30 pull-up max → sets of 20–25) or more weighted work such as 5 × 5, plus harder moves (high pulls, pseudo push-ups, elevated pike push-ups). Endurance builds reps higher with total-accumulation sessions, circuits, back-to-back drop sets and pyramid sets. Both are in the AI drafting rules and shown to Josh beside the request. Build muscle / look is not answered yet, so drafts ask Josh.
- **Moving up:** reps go up once the customer hits the top of the range in a session and it starts to feel slightly comfortable.
- **Age:** 13 and over; 13–17 need a parent's or guardian's agreement, confirmed in the questionnaire and in the checkout statement (consent version `2026-12-12`).
- **Turnaround:** paid personalised plans within 48 hours of payment (or the questionnaire, if later), with an automatic late message after that (see [coaching blocks](COACHING_BLOCKS.md)).

## Optional AI connection — disabled by default

The customer form (`TrainingIntake.tsx`) always sends `aiConsent: false`. Josh can prepare and approve plans manually. The server refuses a drafting request without recorded permission, even if the provider is configured.

Server-only `GROQ_API_KEY`, `AI_FREE_TIER_VERIFIED=1` and `AI_DATA_SETTINGS_VERIFIED=1` are all required. The flags attest operator verification; they cannot establish billing state themselves. Before enabling, verify the actual account remains on Groq Free without a paid upgrade, its retention controls and the applicable privacy/international-transfer arrangements. Keep the feature disabled if any of those checks are incomplete.

The coach-only adapter uses Groq's OpenAI-compatible endpoint and `openai/gpt-oss-120b`. It has a timeout, a small request limit, no tools, no automatic retries and no paid fallback. It passes the training answers, source, previous draft and coach feedback. Free text can identify someone even though the adapter does not add the account name or email. The server blocks requests marked for suitability discussion or reporting an injury before calling the provider.

Output is an untrusted private draft. Josh must check exercise choice, volume, progression, missing details and suitability. The prompt prohibits weightlifting beyond weighted dips/pull-ups/squats, universal high-volume starting targets, training through pain, medical advice and fabricated missing programme weeks. A prompt is not a clinical validation system; no generated plan is delivered automatically.

Provider references checked 4 December 2026:

- https://console.groq.com/docs/openai
- https://console.groq.com/docs/models

No live provider key or free account has been verified by this implementation. Model quality, real free-tier quotas and live delivery remain deployment acceptance checks.

## Customer questions

The public programme page and catalogue link to `/learn/assistant`. Visitors can compare the four packages, choose the support they want and look up programme or exercise guidance. Answers come from Josh’s questionnaire and final guides. The browser matches questions to fixed answers. For guide topics it sends only the topic ID to `/api/assistant/guide/:topic`. The server releases guide text to coaches and customers with an eligible paid product or current coaching block. Personal or unresolved questions offer a handoff. A verified customer presses **Send this question to Josh** to create a ticket in Coach Studio → Messages. Josh’s reply appears under **Message Josh** in the customer’s account. The sample workspace cannot send tickets.

## Still required for the complete product

- Upload the course PDFs and mapped technique videos, verify private playback and add Stripe Prices. Resolve the [publication blockers](PRODUCTS.md#open-points-for-josh) before publishing the 12-week programmes and customised plan.
- Confirm unsupported day counts (Josh gave splits for 1–2, 3 and 4 days), support/access duration, the squat minimum for weighted work (the screenshot was cut off), how injury answers are handled as health data, how "Build muscle / look" changes a plan, and his moving-up rule: he ticked "top of the range on every set, 2 sessions in a row" but wrote "top of the range in 1 session, when it becomes slightly comfortable" (the written rule is used).
- Review the standard message with Josh (`TODO(Josh)` in `PlanReviews.tsx`). Josh can edit it before approving each version.
- Review the proposed [coaching setup fee](COACHING_BLOCKS.md#coaching-terms) and per-product cancellation wording before sales.

The platform remains a preview. Production promotion and activating providers are separate from implementing this workflow.
