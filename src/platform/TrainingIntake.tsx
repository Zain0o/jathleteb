import { useEffect, useState } from "react";
import { api } from "./api";
import "./plan-reviews.css";
type Placement = {
  level: string | null;
  reason: string;
  assistance?: string[];
  suggestion?: string;
  weighted?: string;
  flag?: string;
};
import { formatExpected } from "./late";
import { Recommendation } from "./Recommendation";
type Intake = {
  id: string;
  placement: Placement;
  plan: string | null;
  sent_at: string | null;
  downloaded_at?: string | null;
  answers: { offer?: string };
  late_notice_at?: string | null;
  expected_by?: string;
  late?: boolean;
  message?: string | null;
  version?: number | null;
  next_update_due?: string | null;
};
// Josh's plan-builder answer 7: the £50 plan is one week, repeated.
// TODO(Josh): for how many weeks to repeat it before checking back.
const oneWeekPlanNote = "One training week: repeat it each week.";
const offers = [
  [
    "programme",
    "12-week programme · £250",
    "A fixed programme matched to your level, with workouts, guides and account support.",
  ],
  [
    "pdf",
    "Routine PDF · £25",
    "A fixed weekly routine to follow independently. No coaching support.",
  ],
  [
    "customised",
    "Customised 7-day plan · £50",
    "A personalised seven-day split, reviewed by Josh.",
  ],
  [
    "coaching",
    "Online coaching",
    "A personalised plan, weekly check-ins and direct support. Ask Josh about availability and the current payment options.",
  ],
] as const;
const goals = [
  ["endurance", "Endurance"],
  ["strength", "Strength"],
  ["build-muscle", "Build muscle / look"],
] as const;
const personalised = (offer: string) =>
  offer === "customised" || offer === "coaching";
const yes = (f: FormData, name: string) => f.get(name) === "yes";
export function TrainingIntake({ demo = false }: { demo?: boolean }) {
  const [items, setItems] = useState<Intake[]>([]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false),
    [offer, setOffer] = useState(""),
    [injury, setInjury] = useState(false),
    [age, setAge] = useState("");
  useEffect(() => {
    if (demo) return;
    let active = true;
    void api<{ intakes: Intake[] }>("/training-intakes")
      .then((r) => {
        if (active)
          setItems((current) => [
            ...current,
            ...r.intakes.filter(
              (item) => !current.some((saved) => saved.id === item.id),
            ),
          ]);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [demo]);
  return (
    <>
      <div className="academy-heading">
        <h1>
          YOUR STARTING POINT<span>.</span>
        </h1>
        <p>A few details to help Josh find the right training for you.</p>
      </div>
      <div className="training-layout">
        <form
          className="academy-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (demo) return;
            setBusy(true);
            setError("");
            const f = new FormData(e.currentTarget);
            const chosen = String(f.get("offer"));
            const answers = {
              // Only the personalised plans ask for a goal.
              ...(personalised(chosen) ? { goal: f.get("goal") } : {}),
              experience: f.get("experience"),
              offer: chosen,
              weighted: yes(f, "weighted"),
              age: f.get("age"),
              ...(f.get("age") === "13-17"
                ? { guardianConsent: f.get("guardianConsent") === "on" }
                : {}),
              injury: yes(f, "injury"),
              ...(yes(f, "injury") && String(f.get("injuryNote") ?? "").trim()
                ? { injuryNote: f.get("injuryNote") }
                : {}),
              days: Number(f.get("days")),
              pullups: Number(f.get("pullups")),
              dips: Number(f.get("dips")),
              pushups: Number(f.get("pushups")),
              muscleups: Number(f.get("muscleups")),
              needsDiscussion: f.get("needsDiscussion") === "on",
              // Customers are not offered AI drafting; always send no permission.
              aiConsent: false,
            };
            try {
              const result = await api<{
                id: string;
                placement: Placement;
              }>("/training-intakes", "POST", answers);
              setItems((old) => [
                {
                  ...result,
                  answers: { offer: String(answers.offer) },
                  plan: null,
                  sent_at: null,
                },
                ...old,
              ]);
              setSaved(true);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {saved ? (
            <div role="status">
              <h2>THANK YOU. JOSH HAS YOUR DETAILS.</h2>
              <p>
                Your answers are saved for review. No purchase has been made.
                Any personalised plan stays private until Josh reviews and sends
                it.
              </p>
              {personalised(offer) && (
                <p>
                  Josh sends your personalised plan to your account within 48
                  hours after you’ve both paid and submitted your training
                  details.
                </p>
              )}
              <Recommendation />
              <a href="/learn/courses" className="academy-secondary">
                Explore programmes
              </a>
            </div>
          ) : (
            <>
              <fieldset disabled={busy || demo}>
                <legend>01 / Your training</legend>
                <label>
                  What training have you done so far?
                  <textarea
                    name="experience"
                    required
                    minLength={3}
                    maxLength={800}
                    rows={2}
                  />
                </label>
                <p className="academy-help">
                  Josh&rsquo;s programmes need a pull-up bar, dip bars, a low
                  bar for Australian pulls and resistance bands.
                </p>
                <label>
                  Days you can train each week
                  <select name="days" defaultValue="3">
                    {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                      <option key={n} value={n}>
                        {n} days
                      </option>
                    ))}
                  </select>
                </label>
                <fieldset className="training-choice">
                  <legend>Do you want weighted calisthenics?</legend>
                  <label className="academy-checkbox">
                    <input type="radio" name="weighted" value="yes" required />
                    <span>Yes</span>
                  </label>
                  <label className="academy-checkbox">
                    <input type="radio" name="weighted" value="no" required />
                    <span>No</span>
                  </label>
                </fieldset>
                <label>
                  Your age
                  <select
                    name="age"
                    required
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                  >
                    <option value="" disabled>
                      Choose
                    </option>
                    <option value="under-13">Under 13</option>
                    <option value="13-17">13–17</option>
                    <option value="18+">18 or over</option>
                  </select>
                </label>
                {age === "under-13" && (
                  <p className="academy-notice" role="status">
                    JathleteB training is for people aged 13 and over.
                  </p>
                )}
                {age === "13-17" && (
                  <label className="academy-checkbox">
                    <input type="checkbox" name="guardianConsent" required />
                    <span>
                      A parent or guardian has agreed to me starting this
                      training.
                    </span>
                  </label>
                )}
                <fieldset className="training-choice">
                  <legend>
                    Any current injuries or anything stopping you training?
                  </legend>
                  <label className="academy-checkbox">
                    <input
                      type="radio"
                      name="injury"
                      value="yes"
                      required
                      onChange={() => setInjury(true)}
                    />
                    <span>Yes</span>
                  </label>
                  <label className="academy-checkbox">
                    <input
                      type="radio"
                      name="injury"
                      value="no"
                      required
                      onChange={() => setInjury(false)}
                    />
                    <span>No</span>
                  </label>
                </fieldset>
                {injury && (
                  <label>
                    Briefly, what is it? (optional)
                    <textarea
                      name="injuryNote"
                      maxLength={500}
                      rows={2}
                      placeholder="Keep it short. No medical history needed."
                    />
                  </label>
                )}
              </fieldset>
              <fieldset disabled={busy || demo}>
                <legend>02 / Your current reps</legend>
                <p>
                  Enter your current best clean set. Use 0 if you cannot do a
                  movement yet; you do not need to test now.
                </p>
                <div className="training-reps">
                  {[
                    ["pullups", "Pull-ups"],
                    ["dips", "Dips"],
                    ["pushups", "Push-ups"],
                    ["muscleups", "Muscle-ups"],
                  ].map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <input
                        name={key}
                        type="number"
                        min="0"
                        max="1000"
                        step="1"
                        required
                        inputMode="numeric"
                      />
                    </label>
                  ))}
                </div>
                <label className="academy-checkbox">
                  <input name="needsDiscussion" type="checkbox" />
                  <span>
                    I need to discuss suitability or an unclear answer with
                    Josh.
                  </span>
                </label>
              </fieldset>
              <fieldset disabled={busy || demo}>
                <legend>03 / The support you want</legend>
                {offers.map(([value, label, detail]) => (
                  <label className="training-offer" key={value}>
                    <input
                      type="radio"
                      name="offer"
                      value={value}
                      required
                      onChange={() => setOffer(value)}
                    />
                    <span>
                      <strong>{label}</strong>
                      <small>{detail}</small>
                    </span>
                  </label>
                ))}
                {personalised(offer) && (
                  <fieldset className="training-choice">
                    <legend>What is your main goal?</legend>
                    {goals.map(([value, label]) => (
                      <label className="academy-checkbox" key={value}>
                        <input
                          type="radio"
                          name="goal"
                          value={value}
                          required
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </fieldset>
                )}
              </fieldset>
              <p className="academy-help">
                This sends your details to Josh. It does not buy a package or
                reserve a coaching place. <a href="/privacy">Privacy policy</a>
              </p>
              <button
                className="academy-button"
                disabled={busy || demo || age === "under-13"}
              >
                {busy
                  ? "Sending your details…"
                  : demo
                    ? "Sample only · nothing is sent"
                    : "Send my training details"}
              </button>
            </>
          )}
          {error && (
            <p role="alert" className="academy-error">
              {error}
            </p>
          )}
        </form>
        <aside className="training-summary">
          <h2>A PLAN THAT FITS.</h2>
          <p>
            Josh’s programmes offer a complete structure for independent
            training. Coaching adds individual adjustments and regular support.
          </p>
          <p>
            Rep ranges help find your starting level. Mixed answers and
            suitability questions go to Josh.
          </p>
          <p>
            Fixed programmes follow the published routine. Personalised plans
            are reviewed before delivery.
          </p>
        </aside>
      </div>
      {items.length > 0 && (
        <section className="academy-history">
          <h2>YOUR TRAINING REQUESTS</h2>
          {items.map((i) => (
            <article key={i.id}>
              <h3>
                {i.plan
                  ? "Your reviewed plan"
                  : i.placement.level
                    ? `${i.placement.level} starting point`
                    : "Josh will confirm your starting point"}
              </h3>
              <p>{i.placement.reason}</p>
              {i.placement.assistance && (
                <ul>
                  {i.placement.assistance.map((tip) => (
                    <li key={tip}>{tip}</li>
                  ))}
                </ul>
              )}
              {i.placement.suggestion && <p>{i.placement.suggestion}</p>}
              {i.plan ? (
                <>
                  {i.version && i.version > 1 && (
                    <p className="academy-eyebrow">
                      Updated plan · version {i.version}
                    </p>
                  )}
                  {i.next_update_due && (
                    <p className="academy-help">
                      Josh updates your coaching plan every 4 weeks. Your next
                      update is due by{" "}
                      {new Intl.DateTimeFormat("en-GB", {
                        day: "numeric",
                        month: "long",
                      }).format(new Date(i.next_update_due))}
                      .
                    </p>
                  )}
                  {i.message && (
                    <blockquote className="plan-message preserve-lines">
                      {i.message}
                      <footer>Josh</footer>
                    </blockquote>
                  )}
                  {i.answers.offer === "customised" && (
                    <p>
                      <strong>{oneWeekPlanNote}</strong>
                    </p>
                  )}
                  <p className="preserve-lines">{i.plan}</p>
                  <a
                    className="academy-secondary"
                    href={`/api/training-intakes/${i.id}/plan.pdf`}
                    download
                  >
                    Download your plan (PDF)
                  </a>
                </>
              ) : (
                <p role={i.late ? "status" : undefined}>
                  {i.expected_by
                    ? i.late
                      ? `Your plan is taking longer than expected. Expect it by ${formatExpected(i.expected_by)}.`
                      : `Josh is preparing your plan. Expect it by ${formatExpected(i.expected_by)}.`
                    : i.late
                      ? "Your plan is taking longer than expected. Josh will update you here."
                      : "Details received. Your personalised plan, if included in your purchase, will appear here after Josh sends it."}
                </p>
              )}
            </article>
          ))}
        </section>
      )}
    </>
  );
}
