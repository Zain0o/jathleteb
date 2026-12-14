export const policyVersion = "12 December 2026";
export type PolicyKey = "terms" | "privacy" | "copyright";
export const policies: Record<
  PolicyKey,
  {
    title: string;
    intro: string;
    /** Search and link-preview summary of the whole policy page. */
    description: string;
    sections: { title: string; paragraphs: string[] }[];
  }
> = {
  terms: {
    title: "TERMS OF USE.",
    intro: "Clear terms for your programmes, personal account and coaching.",
    description:
      "Terms of use for JATHLETEB programmes, personal accounts and online coaching: who you are buying from, cancellation and statutory rights, and your personal licence.",
    sections: [
      {
        title: "Who you are buying from",
        paragraphs: [
          "JATHLETEB is the trading name of JATHLETEB LTD, a company registered in England and Wales (company number 15282754). Our registered office and business correspondence address is 71–75 Shelton Street, Covent Garden, London, WC2H 9JQ, United Kingdom. Email jathleteb@gmail.com for purchase, access or cancellation questions. This is a pre-launch platform preview. Sample programmes are labelled and are not Josh’s finished paid content.",
        ],
      },
      {
        title: "Courses and online coaching are different purchases",
        paragraphs: [
          "Each 12-week programme costs £250. Choose 3 or 5 days a week. All levels offer bodyweight training. Weighted versions are available at Intermediate and Advanced. Weekly programme PDFs are £25 and come without coaching support. A customised 7-day plan prepared by Josh from your answers is £50 and is delivered as a PDF in your account. Josh sends personalised plans within 48 hours after you have both paid and submitted your training details. Personal online coaching is a separate service at £200 for 4 weeks or £500 for 12 weeks, with a limited number of places. A course purchase does not include personal coaching or private WhatsApp access. The relevant offer must explain its content, access period, total price, billing and cancellation arrangements before you pay.",
          "Only a confirmed payment grants the relevant paid access. An order confirmation page, sample account or browser change is not proof of payment. Coaching contact access is personal and subject to a current coaching entitlement. Third-party purchases remain subject to the seller’s own checkout terms and your applicable consumer rights.",
        ],
      },
      {
        title: "Cancellation and statutory rights",
        paragraphs: [
          "JATHLETEB does not offer refunds for a change of mind beyond your legal cancellation rights, and there is no discretionary money-back guarantee. Where your legal cancellation right has validly ended, changing your mind does not entitle you to a refund.",
          "For online digital content, UK consumers normally have a 14-day cancellation period. Losing that right through immediate delivery requires your express prior consent, acknowledgement of the loss of that right, and the required confirmation. Payment, logging in or accepting general terms alone does not waive it. Until those requirements have been met, applicable cancellation rights remain. Before payment you are asked to tick the statement for your chosen product. Its terms are shown on the payment page and the version you accept is recorded with your order. Once payment is confirmed, we send you an email with those terms.",
          "For a weekly programme PDF, the checkout statement explains that your 14-day cancellation right ends when you download it.",
          "The 12-week programme and customised plan are still in preview. Before they go on sale, we need to confirm what counts as opening a programme and whether the refund terms for a customised plan depend on delivery to your account or download of the PDF. The draft terms for a customised plan say that if you cancel before delivery, you pay for the work already done. If you were placed at the wrong programme level, Josh will move you to the right level free of charge.",
          "Personal coaching is a service, with different cancellation rules. Starting coaching early requires an express request. Any lawful deduction on cancellation must reflect the service actually supplied; the digital-content rule cannot simply be applied to coaching. Online coaching is offered in 4-week (£200) and 12-week (£500) blocks. The proposed refund terms and setup fee are still under review before sales. The draft checkout statement requests an immediate start and sets out Josh's proposal: you can cancel within 14 days of purchase for a refund, minus a £100 setup fee for building your personalised plan, which is non-refundable however soon you cancel (£100 back on the 4-week block, £400 back on the 12-week block); after 14 days there are no refunds, but Josh will always work with you to fix any problems. Josh handles all refund requests himself. Existing monthly subscribers keep their current plan and can request cancellation of future renewals by emailing Josh, without affecting any rights relating to the current service.",
          "Nothing here removes rights relating to faulty or misdescribed content, services not supplied with reasonable care and skill, or other rights that cannot legally be excluded. Contact jathleteb@gmail.com to report a problem or cancel; include your account email, order reference and purchase date. A clear cancellation statement is sufficient—no special form is compulsory.",
        ],
      },
      {
        title: "Your personal licence",
        paragraphs: [
          "Your account and course access are for your own personal learning. Do not share login credentials, sell or transfer access, let another person use your account, distribute video links, copy or record lessons, or republish materials, except where the law permits. Only files explicitly offered with a download action may be saved for your personal use. See the Copyright & content licence for details.",
          "Access may be paused where there is evidence of unauthorised sharing or a security incident. Josh should explain the reason and give you a way to challenge a mistake. Restrictions must be proportionate and cannot remove non-excludable consumer rights.",
        ],
      },
      {
        title: "Training responsibly",
        paragraphs: [
          "JathleteB training is for people aged 13 and over. If you are 13–17, a parent or guardian must agree before you start training or buy anything, and you confirm this in the training questionnaire and at checkout.",
          "Programmes provide fitness education, not medical diagnosis or treatment. Work within your ability and seek an appropriately qualified professional’s advice where needed. Stop if you experience pain or feel unwell. Individual results vary; no specific physical result is guaranteed. These terms do not exclude responsibility where it cannot lawfully be excluded.",
        ],
      },
      {
        title: "Your contributions and changes",
        paragraphs: [
          "You retain ownership of the check-ins, messages and other original contributions you submit. You give JATHLETEB permission to use them only to provide your training service and support. Publishing your image, testimonial or training update requires separate permission.",
          "Material changes to a paid service or these terms must be communicated. A later policy update does not retrospectively remove rights or change an existing purchase without a lawful basis.",
        ],
      },
    ],
  },
  copyright: {
    title: "YOUR TRAINING. YOUR ACCESS.",
    intro:
      "Copyright & content licence: learn from the work, protect the work.",
    description:
      "Copyright & content licence for JATHLETEB lessons and resources: what you can do with your access, what is restricted and how to ask for permission.",
    sections: [
      {
        title: "Ownership",
        paragraphs: [
          "Original JATHLETEB lesson videos, programme text, exercise demonstrations, photographs, graphics, branding and downloadable resources belong to JATHLETEB/Josh or the relevant rights holder. Buying access gives you a personal licence to use the content; it does not transfer copyright. Third-party assets and software keep their own licences.",
        ],
      },
      {
        title: "What you can do",
        paragraphs: [
          "Watch lessons through your own authorised account and use the instruction for your own training. Save and print a resource only where it is explicitly offered as a downloadable resource, for personal use. Your own workout notes and progress records remain yours. Nothing here overrides a lawful copyright exception, accessibility right or permission given separately by the rights holder.",
        ],
      },
      {
        title: "What is restricted",
        paragraphs: [
          "Unless separately authorised or permitted by law, do not download or extract lesson videos; take screenshots, screen recordings or audio recordings of lessons; livestream, repost or distribute content; share your account, playback links, private coaching links or copies of PDFs; sell or sublicense access; or remove copyright notices or watermarks. Do not bypass access controls or copy the course to create a competing product.",
        ],
      },
      {
        title: "How content is protected",
        paragraphs: [
          "Lesson media is checked against your signed-in account and active course access. Video playback uses short-lived, session-bound grants and limits concurrent playback across different signed-in sessions. The player displays an account watermark, removes supported download/casting/picture-in-picture options and pauses when you hide the page. Resources explicitly offered as downloads are still available for personal use.",
          "These measures deter casual copying. They are not digital rights management and cannot guarantee that screenshots, screen recordings, browser tools, an external camera or copying by an authorised viewer are prevented. Do not assume that content displayed on a personal device is technically impossible to copy.",
        ],
      },
      {
        title: "Permission requests and infringement reports",
        paragraphs: [
          "For permission, accessibility needs or an infringement report, email jathleteb@gmail.com. Identify the work, explain your relationship to it and provide the relevant page or location and evidence. Do not send passwords or unrelated personal information. Reports should be reviewed before any action is taken.",
        ],
      },
    ],
  },
  privacy: {
    title: "PRIVACY, IN PLAIN SIGHT.",
    intro: "How your account, training information and purchases are handled.",
    description:
      "How JATHLETEB handles your account, training information and purchases: what is used and why, who can receive it, how long it is kept and your rights.",
    sections: [
      {
        title: "Who is responsible",
        paragraphs: [
          "JATHLETEB LTD is the controller responsible for personal information used by this platform. We are registered in England and Wales with company number 15282754. Our registered office and business correspondence address is 71–75 Shelton Street, Covent Garden, London, WC2H 9JQ, United Kingdom. Email jathleteb@gmail.com for privacy questions or requests. This is a pre-launch notice: final service-provider, international-transfer and retention arrangements must be completed before public launch. Do not enter real sensitive information into the sample workspace.",
        ],
      },
      {
        title: "Information used",
        paragraphs: [
          "A connected account uses your name, email address, securely hashed password, verification/reset tokens and session identifiers. Training features store the workouts, exercise sets/repetitions, skills, lesson completion, check-ins and feedback that you submit. We record your level retest results, repeated coaching weeks and waiting list entry if you use those features.",
          "We store messages you send to Josh, including questions you choose to share through the assistant, and his replies.",
          "Purchase records include the product, price, currency, payment references, accepted terms and access status. We also record the first request to open a programme or download its guide, the first request to download a weekly PDF, and when a customised plan is delivered and first downloaded. Stripe handles payment-card details through its own checkout; JATHLETEB does not receive or store your full card number.",
          "Coach accounts also use an encrypted authenticator secret, hashes of one-use backup codes and security-attempt records. The setup key and new backup codes are shown during setup so the coach can save them privately; they are not sent to an external QR-code service. Password resets do not remove an enrolled authenticator.",
          "Hosting and security providers may process request information such as IP address and user agent to deliver and protect the service. Video access stores a short-lived playback grant linked to your account, current session and video. The on-screen watermark shows your account name and a shortened account reference, not your email address.",
          "The sample workspace keeps demonstration changes in the current page session. It does not turn a sample enrolment into a real purchase, send check-ins to Josh, or unlock private coaching contact access.",
        ],
      },
      {
        title: "Training intake",
        paragraphs: [
          "Your training intake records your age range (13–17 or 18 and over, plus a parent's or guardian's agreement if you are under 18), your experience, available days, rep counts, whether you want weighted calisthenics, whether an injury or anything else is stopping you training (with a short optional note), your requested package, your goal if you choose a customised plan or online coaching, and whether you want a suitability discussion. An injury answer can be health information, so keep any note brief and do not include a medical history. Josh reviews injury answers himself before anything else. Josh can see your answers and review your starting level. Private draft plans are not visible to other customers.",
        ],
      },
      {
        title: "Why information is used",
        paragraphs: [
          "Account access, course delivery, purchases and requested coaching use information needed to perform the agreement with you or take steps you request before an agreement. Preventing account abuse, investigating access problems and protecting copyrighted content rely on legitimate interests in a secure and fair service. Records needed for applicable tax, accounting or other legal duties rely on those legal obligations.",
          "No advertising or marketing consent is bundled into registration or buying a programme. Optional marketing would require a separate appropriate basis and a way to opt out. JATHLETEB does not sell your personal information. There is no automated decision-making with legal or similarly significant effects in this platform.",
        ],
      },
      {
        title: "Who can receive it",
        paragraphs: [
          "Josh and authorised service administrators can access the information needed to run your training service. The planned production providers are Render in Frankfurt for the app and server, Supabase in London (eu-west-2) for the database and storage, Stripe for payments, and Resend for email. These providers process the relevant information to deliver those features. Final service-provider arrangements and any overseas-transfer safeguards must be confirmed before public launch.",
          "Instagram enquiries and WhatsApp coaching take place with those services under their own privacy terms. Private WhatsApp access is released only to the entitled paid coaching customer. Joining a WhatsApp group may make your profile or phone number visible to its members according to WhatsApp’s settings; check these before joining. Your check-ins or photos are not public testimonials without separate permission.",
        ],
      },
      {
        title: "Sensitive information",
        paragraphs: [
          "The training intake allows optional brief notes about injuries or movement limitations so Josh can adjust your training safely. Keep these notes relevant to your training; do not share full medical records, a medical history or sensitive clinical documents. Injury or movement limitation notes can be health information. Permission for ordinary account processing does not automatically authorise processing health information. Contact Josh if you have shared sensitive information beyond what is needed for your training by mistake.",
        ],
      },
      {
        title: "Cookies, storage and security",
        paragraphs: [
          "Connected accounts use an essential, HttpOnly sign-in cookie for up to seven days, with same-site protection and HTTPS in production. Verification and password-reset links expire after 30 minutes. Video grants expire after 90 seconds without renewal. Access expiry is not a promise that all associated records have already been deleted.",
          "Coach sign-in requires an authenticator code or unused backup code before access to the training workspace. Initial setup and incomplete security checks expire after ten minutes. Repeated failed security attempts cause a temporary account-wide lockout.",
          "The site has no advertising cookies. On the homepage and the terms, privacy and copyright pages we use Vercel Web Analytics, which is cookieless and counts page views in aggregate only; it does not build personal profiles. Fonts and website images are served with the site. Hosting security/access features and external sites you visit may have their own storage. We use access checks and private, non-cacheable media responses to protect personal information; no internet service can promise absolute security.",
        ],
      },
      {
        title: "Retention",
        paragraphs: [
          "Connected account holders can use Account → Delete my account, confirm their current password and type DELETE. This permanently removes their profile, sessions, reset and verification tokens, course access, lesson progress, workouts, skill records, coaching check-ins, training intake, plans, retests, repeated weeks, waiting list entry and support messages from the active learning database. Coaching subscriptions are cancelled and open checkouts closed before deletion can finish. Deletion does not automatically refund a purchase. Limited transaction evidence is retained without the account link for accounting, payment disputes and payment-event reconciliation; it is not a usable training account. Payment-provider records and conversations held in WhatsApp are managed separately.",
          "Training and account information is kept while needed to provide your account and service, resolve an outstanding issue or meet a legal obligation. After an account closes or you request deletion, records should be deleted or anonymised unless there is a specific lawful reason to retain them, such as an unresolved payment dispute or required accounting evidence. Retained data must be limited to that purpose. Backups and operational cleanup must follow the final retention schedule, which remains to be confirmed before live launch.",
        ],
      },
      {
        title: "Your rights and how to use them",
        paragraphs: [
          "Depending on the applicable basis and circumstances, you can request access, correction, deletion, restriction, or a portable copy of your information. You may object to processing based on legitimate interests, including content-protection processing, and to direct marketing. Where processing relies on consent you can withdraw it without affecting earlier lawful processing.",
          "Email jathleteb@gmail.com from your account address with your request. Josh may need proportionate identity checks before disclosing or changing account data. Some information is necessary to deliver an account or purchase; without it the relevant service cannot be provided. You can also complain to the UK Information Commissioner’s Office at ico.org.uk/make-a-complaint/.",
        ],
      },
    ],
  },
};
