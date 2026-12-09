# Coaching intake and plan review

Implemented from Josh's questionnaire and follow-up confirmation on 4 December 2026. This is the first integrated delivery slice, not a claim that the entire package catalogue is ready to sell.

## Available now

- Signed-in, email-verified customers submit goals, experience, equipment, available days, four rep counts, package interest and optional AI permission at `/learn/training`. Programmes link to this page. Submission is not a purchase or reservation.
- Placement uses Josh's rep thresholds, most votes and the lower level on a tie. Zero fundamentals and suitability concerns require review. Muscle-ups follow Josh's confirmed table (5 December): 0 is Beginner, 1–5 Intermediate, 6+ Advanced, so zero muscle-ups no longer needs review.
- Coach Studio → Plan reviews shows requests and private drafts. Only customised and coaching requests can have drafts; fixed PDF and 12-week programme requests cannot.
- Josh selects a source level after reviewing the answers. Source snapshots come from Josh's final £25 weekly PDFs (6 December 2026); the intermediate Monday dips (5 × 15–20) are now correct in the PDF itself, so no override is applied. The ten 12-week programmes are delivered separately as paid course content (see [12-week programmes](PROGRAMMES.md)).
- Manual edits and AI revisions increment the version and clear approval. Stale writes and approvals fail. Sending requires approval of that exact version and a server/provider-verified current online coaching purchase belonging to the customer.
- A customised (£50) plan can be sent only against a confirmed, unrefunded £50 order that has not already delivered a plan; each order delivers exactly one plan (see [products](PRODUCTS.md)). Customers download a delivered plan as a PDF, and the first download is recorded.
- Josh reviews the draft side by side with its starting point: the original programme for a first version, or the last sent version for an update. Changed lines are highlighted. He also writes (or starts from a standard) message to the customer; editing the plan or the message clears approval, and approving never sends anything.
- Coaching plans get follow-on versions: after a version is sent, **Start an updated version** opens a private draft from it. The customer keeps seeing the last sent version until Josh approves and sends the update. Every sent version and its message is kept unchanged in `plan_deliveries` (migration `0015-plan-versions`); the account and PDF show the latest. Customised (£50) plans are delivered once and cannot be revised.
- Sending publishes an immutable plan version in that customer's account. A separate email button sends a sign-in link, not private plan content. Notification retries use a stable provider idempotency key, stop after 23 hours and never claim delivery in local dev-mail mode. No automatic email is triggered by approval.
- Requests and drafts cascade on account deletion. Coach routes use existing role, MFA, CSRF and audit controls. Customers never receive unpublished draft bodies or source snapshots.

Coaching blocks, the 25-client cap, the waiting list, late notices and check-in questions are described in [coaching blocks](COACHING_BLOCKS.md).

## Optional AI connection — disabled by default

Server-only `GROQ_API_KEY`, `AI_FREE_TIER_VERIFIED=1` and `AI_DATA_SETTINGS_VERIFIED=1` are all required. The flags attest operator verification; they cannot establish billing state themselves. Before enabling, verify the actual account remains on Groq Free without a paid upgrade, its retention controls and the applicable privacy/international-transfer arrangements. Keep the feature disabled if any of those checks are incomplete.

The adapter uses Groq's documented OpenAI-compatible endpoint and the production `openai/gpt-oss-120b` model. It has a timeout, a small coach-request rate limit, no tools, no automatic retries and no paid fallback. It passes the training answers, source, previous draft and coach feedback; it does not add the customer's account name or email. Free-text fields can still contain identifying information, so the intake explicitly asks customers not to include it. AI requires optional customer permission and is blocked for a request marked for suitability discussion.

Output is an untrusted private draft. Josh must check exercise choice, volume, progression, missing details and suitability. The prompt prohibits weightlifting beyond weighted dips/pull-ups/squats, universal high-volume starting targets, training through pain, medical advice and fabricated missing programme weeks. A prompt is not a clinical validation system; no generated plan is delivered automatically.

Provider references checked 4 December 2026:

- https://console.groq.com/docs/openai
- https://console.groq.com/docs/models

No live provider key or free account has been verified by this implementation. Model quality, real free-tier quotas and live delivery remain deployment acceptance checks.

## Customer questions

The public programme page and catalogue link to `/learn/assistant`. Visitors can compare the four packages, choose the support they want and look up programme or exercise guidance. Answers come from Josh’s questionnaire and final guides. Lookup runs in the browser and uses no provider account, model tokens or chat storage. Personal or unresolved questions offer a handoff. A verified customer presses **Send this question to Josh** to create a ticket in Coach Studio → Messages. Josh’s reply appears under **Message Josh** in the customer’s account. The sample workspace cannot send tickets.

## Still required for the complete product

- Upload the three level guides and nutrition guide as course PDFs, add Stripe Prices and publish the ten imported 12-week programmes, and supply technique videos.
- Confirm weighted suitability, unsupported day counts, zero-rep treatment, initial turnaround, support/access duration and permitted substitutions. No 24-hour delivery promise is made.
- The assistant and standard customer message use neutral wording until Josh supplies his voice (`TODO(Josh)` in `PlanReviews.tsx`); AI drafting does not write the message yet.
- Finalise customer-facing messages and notification automation, and complete the pre-launch review of the product terms documented in [Products](PRODUCTS.md).

The course-branch release remains a preview. Production promotion and activating providers are separate from implementing this workflow.
