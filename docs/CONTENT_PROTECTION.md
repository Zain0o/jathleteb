# Content protection and policy boundaries

The platform includes public Terms of use (`/terms`), Privacy notice (`/privacy`) and Copyright & content licence (`/copyright`). Policy links appear in the marketing footer, learning footer and account sign-in/registration surface. These are original draft texts describing the actual implementation, not a legal-compliance certification.

## Purchase wording

There is no separate refund-policy page and no extra discretionary money-back guarantee. The terms preserve rights that cannot lawfully be excluded. UK digital-content cancellation rights cannot be treated as waived merely by buying, signing in or accepting general terms. Checkout now records express immediate-supply consent and acknowledgement, and confirmed purchases enter the retryable confirmation-email flow. The hosted rehearsal covered consent and unpaid checkout expiry; it did not prove paid confirmation delivery or establish that every legal requirement for a valid waiver has been met. Personal coaching is a service and its cancellation rules are separate. Existing payment-provider refund/dispute handling remains enabled, including entitlement revocation.

The public email, jathleteb@gmail.com, is used for enquiries and rights requests. On 12 November 2026 the owner confirmed JATHLETEB LTD (company 15282754) as the legal trader/controller and approved 71–75 Shelton Street, Covent Garden, London, WC2H 9JQ, United Kingdom for public business correspondence. These details now appear in the platform terms and privacy notice. Final backend providers, storage/transfer safeguards, retention operations and paid purchase-confirmation verification must also be completed before live independent accounts and sales open. Do not advertise this preview as a fully operational or legally reviewed paid service.

## Actual video controls

- Private media stays outside `public/` and the built website. Lesson files require an active enrolment on the published course. Shared technique videos also allow an active paid enrolment on any published programme, weekly routine or customised plan. These checks cover range and HEAD requests. Coaches retain access.
- A video additionally requires an opaque, 256-bit playback grant. Only its hash is stored. It is tied to the user, current server session and media record, lasts 90 seconds without renewal and is never stored in browser local storage.
- Issuing and renewing grants requires same-origin/CSRF-protected requests. Every playback fetch rechecks the current session, grant expiry and course access. A URL forwarded to an anonymous user, different user or different sign-in session does not authorise playback.
- One database-backed playback lease exists per account. An unexpired lease blocks another signed-in session/device. Starting another lesson in the same session replaces the previous token. Visible lesson pages renew every 30 seconds; page hiding pauses playback and stops renewal. Leaving the lesson attempts release; lost connections expire the lease. PostgreSQL coordinates the restriction across app instances.
- Logout/password reset removes associated grants through the session foreign key. Once no qualifying enrolment remains, the student loses access on subsequent media requests. Already buffered/in-flight media cannot be recalled.
- Private responses retain `Cache-Control: private, no-store`; HTTP range requests still support seeking. The player removes supported download/remote-playback/PiP/native-fullscreen controls, prevents its local context/drag menu, and offers container fullscreen where supported so the HTML watermark stays inside that frame.
- A visible watermark shows the authenticated name and a shortened account reference, not an email address. The player and licence message are excluded from printed lessons. Designated lesson PDFs still support their intended personal downloads.

## What is not claimed

This is not DRM. An authorised viewer can inspect network requests, save received video bytes, modify client code/HTML, remove an HTML watermark, use unsupported browser controls, screenshot, record the screen or film it externally. Watermarks and disabled controls deter casual copying; they do not prove a copying event or justify automatic punishment. No global keyboard blocking, clipboard interception, screen monitoring, camera permission or fingerprinting is added.

Stronger commercial video protection would require a chosen DRM-capable streaming/packaging and licence provider, platform support, production credentials, ownership/usage terms and integration testing. Even DRM cannot promise that all screenshots/recordings or external-camera copying are impossible. A forensic/burned-in per-viewer watermark would be stronger than the removable HTML overlay. Neither system is installed by this release.

## Source guidance consulted

- [GOV.UK: Online and distance selling](https://www.gov.uk/online-and-distance-selling-for-businesses/online-selling): digital content, cancellation and confirmation.
- [GOV.UK: Accepting returns and giving refunds](https://www.gov.uk/accepting-returns-and-giving-refunds): statutory rights cannot be removed by a blanket statement.
- [ICO: What privacy information should we provide?](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/the-right-to-be-informed/what-privacy-information-should-we-provide/): controller identity, purposes/bases, recipients, retention and rights.
- [ICO: Special-category data](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/special-category-data/what-is-special-category-data/): health information needs additional consideration. Existing check-in forms ask users not to submit medical/sensitive information.

## Operational verification

Migration `0003-video-playback` preserves existing data and is versioned alongside the coaching migration. API regression coverage exercises authentication, CSRF, copied-token rejection, expiry, renewal, concurrent sign-ins, byte ranges, release, enrolment revocation and logout. A protected frontend preview does not itself host the Node API or private videos; browser/API integration is verified separately with an isolated local fixture. Real private media hosting and Stripe configuration remain separate deployment requirements.
