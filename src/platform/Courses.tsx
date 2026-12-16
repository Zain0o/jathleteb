import { BrandLoader } from "../components/BrandLoader";
import { useEffect, useState } from "react";
import { CoachingPlans } from "./CoachingPlans";
import type { User } from "./types";
import type { Course } from "./types";
import { ProgrammeFilters } from "./ui/ProgrammeFilters";
import { CourseCover } from "./CourseCover";
import { purchaseConsent } from "./consent";
import { Recommendation } from "./Recommendation";
import { cataloguePrices } from "../data";
import {
  CANCELLED_CHECKOUT_MESSAGE,
  clearCheckoutParameter,
  readCancelledCheckout,
} from "./returnState";

const disclosures = {
  course:
    "Paid programme · secure Stripe Checkout · no refunds for a change of mind",
  programme:
    "Secure Stripe Checkout · no refunds once opened · free swap if you were placed at the wrong level",
  routine: "PDF download · no coaching support · no refunds once downloaded",
  customised:
    "Prepared by Josh from your answers · no refunds once your PDF is downloaded",
};
const buyLabels = {
  course: "Purchase programme",
  programme: "Buy the 12-week programme",
  routine: "Buy the PDF",
  customised: "Buy a customised plan",
};
export function Courses({
  courses,
  onJoin,
  busy,
  user,
  demo,
  prefix = "/learn",
  embedded = false,
}: {
  user: User | null;
  demo: boolean;
  prefix?: string;
  embedded?: boolean;
  courses: Course[] | null;
  onJoin: (course: Course, consent?: boolean) => Promise<void>;
  busy: boolean;
}) {
  // The landing page links here with ?level= so its PDF buttons open the
  // catalogue already filtered to the level the visitor was viewing.
  const [level, setLevel] = useState(() => {
    const requested = new URLSearchParams(location.search).get("level");
    return requested === "beginner" ||
      requested === "intermediate" ||
      requested === "advanced"
      ? requested
      : "all";
  });
  // Stripe's cancel URL returns here with ?checkout=cancelled. Read it once,
  // then drop only that parameter so a reload cannot replay the notice.
  const [cancelled] = useState(() => readCancelledCheckout(location.search));
  useEffect(() => {
    if (!cancelled) return;
    history.replaceState(
      {},
      "",
      clearCheckoutParameter(location.pathname, location.search, location.hash),
    );
  }, [cancelled]);
  // Paid programmes whose purchase terms the customer has ticked.
  const [agreed, setAgreed] = useState<string[]>([]);
  const matchesLevel = (course: Course, filter: string) =>
    filter === "all" || course.level === filter || course.level === "any";
  const visible =
    courses?.filter((course) => matchesLevel(course, level)) ?? [];
  const counts = Object.fromEntries(
    ["all", "beginner", "intermediate", "advanced"].map((key) => [
      key,
      courses?.filter((course) => matchesLevel(course, key)).length ?? 0,
    ]),
  );
  const requestedProduct = location.hash.slice(1);
  const unavailable =
    !demo &&
    courses &&
    /^(customised-plan|routine-(beginner|intermediate|advanced))$/.test(
      requestedProduct,
    ) &&
    !courses.some((course) => course.id === requestedProduct);
  return (
    <>
      <div className="catalogue-heading">
        {embedded ? (
          <h2>
            TRAINING PROGRAMMES<span>.</span>
          </h2>
        ) : (
          <h1>
            FIND YOUR NEXT LEVEL<span>.</span>
          </h1>
        )}
        {!demo && (
          <nav aria-label="Programme help">
            <a href={`${prefix}/trial`}>Free trial</a>
            <a href="/learn/assistant">Ask JathleteB</a>
            <a href="/learn/training">Training details</a>
          </nav>
        )}
      </div>
      {cancelled && (
        <p className="academy-notice" role="status">
          {CANCELLED_CHECKOUT_MESSAGE}
        </p>
      )}
      {unavailable && (
        <p className="academy-notice" tabIndex={-1} id={requestedProduct}>
          {requestedProduct === "customised-plan"
            ? "The customised plan"
            : "This PDF"}{" "}
          is unavailable here right now.{" "}
          <a href="/learn/assistant">Ask JathleteB</a> about the other options.
        </p>
      )}
      <ProgrammeFilters value={level} onChange={setLevel} counts={counts} />
      <p className="workspace-result-count" role="status">
        {courses && (
          <>
            {visible.length} {visible.length === 1 ? "programme" : "programmes"}
            {level === "all" ? " to explore" : ` at ${level} level`}
          </>
        )}
      </p>
      <div className="course-catalogue">
        {!courses && <BrandLoader label="Loading programmes…" />}
        {courses && !visible.length && (
          <div className="academy-empty">
            <h2>
              {courses.length
                ? "No programmes at this level yet."
                : "PROGRAMMES ARE ON THE WAY."}
            </h2>
            <p>
              {courses.length
                ? "Choose another level to explore Josh’s programmes."
                : "Josh’s published programmes will appear here."}
            </p>
            {courses.length > 0 && (
              <button
                type="button"
                className="academy-secondary"
                onClick={() => setLevel("all")}
              >
                View all programmes
              </button>
            )}
          </div>
        )}
        {visible.map((c) => {
          const purchase = !c.sample && !c.enrolled && Boolean(user) && !demo;
          const unverified = purchase && Boolean(user && !user.verified);
          const consented = agreed.includes(c.id);
          const product: keyof typeof cataloguePrices = c.product ?? "course";
          return (
            <article key={c.id}>
              <CourseCover
                course={c}
                sizes="(max-width: 600px) calc(100vw - 36px), (max-width: 1100px) 45vw, 30vw"
              />
              <div>
                <p className="academy-eyebrow">
                  {c.programme
                    ? `${c.level} · 12 weeks · ${c.programme.days} days a week · ${c.programme.weighted ? "weighted included" : "bodyweight"}`
                    : product === "routine"
                      ? `${c.level} · 7-day routine · PDF download`
                      : product === "customised"
                        ? "Personalised · 7-day split · PDF"
                        : `${c.level} · ${c.lesson_count ?? c.total ?? 0} lessons`}
                </p>
                <h2 id={c.id} tabIndex={-1}>
                  {c.title}
                </h2>
                <p>{c.description}</p>
                <p className="course-disclosure">
                  {c.sample
                    ? "Sample curriculum · free preview"
                    : disclosures[product]}
                </p>
                {!c.sample && (
                  <p className="course-price">£{cataloguePrices[product]}</p>
                )}
                {unverified && (
                  <p
                    className="academy-notice purchase-verification"
                    id={`verify-${c.id}`}
                  >
                    Verify your email before purchasing.{" "}
                    <a href={`${prefix}/account`}>Go to your account</a> to
                    resend the verification link.
                  </p>
                )}
                {purchase && (
                  <label
                    className="academy-checkbox purchase-consent"
                    id={`consent-${c.id}`}
                  >
                    <input
                      type="checkbox"
                      checked={consented}
                      onChange={(e) =>
                        setAgreed((ids) =>
                          e.target.checked
                            ? [...ids, c.id]
                            : ids.filter((id) => id !== c.id),
                        )
                      }
                    />
                    <span>
                      {purchaseConsent[product]}{" "}
                      <a href="/terms" target="_blank" rel="noopener">
                        Terms of use
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    </span>
                  </label>
                )}
                {product === "customised" && c.enrolled ? (
                  <a className="academy-button" href={`${prefix}/training`}>
                    Send your training details
                  </a>
                ) : (
                  <button
                    disabled={busy || unverified || (purchase && !consented)}
                    className="academy-button"
                    aria-describedby={
                      [
                        unverified ? `verify-${c.id}` : null,
                        purchase && !consented ? `consent-${c.id}` : null,
                      ]
                        .filter(Boolean)
                        .join(" ") || undefined
                    }
                    onClick={() => void onJoin(c, consented)}
                  >
                    {!user && !demo
                      ? c.sample
                        ? "Create an account to preview"
                        : "Create an account to buy"
                      : c.enrolled
                        ? "Open programme"
                        : c.sample
                          ? "Explore sample course"
                          : buyLabels[product]}
                    <span className="sr-only"> · {c.title}</span>
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      <Recommendation />
      <CoachingPlans user={user} demo={demo} />
    </>
  );
}
