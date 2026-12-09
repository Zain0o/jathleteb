import { useEffect, useState } from "react";
import { api } from "./api";
import "./plan-reviews.css";
import { lateBy } from "./late";
import { Recommendation } from "./Recommendation";
type Intake = {
  id: string;
  placement: { level: string | null; reason: string };
  plan: string | null;
  sent_at: string | null;
  downloaded_at?: string | null;
  late_notice_at?: string | null;
  message?: string | null;
  version?: number | null;
};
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
export function TrainingIntake({ demo = false }: { demo?: boolean }) {
  const [items, setItems] = useState<Intake[]>([]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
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
            const answers = {
              goal: f.get("goal"),
              experience: f.get("experience"),
              equipment: f.get("equipment"),
              offer: f.get("offer"),
              days: Number(f.get("days")),
              pullups: Number(f.get("pullups")),
              dips: Number(f.get("dips")),
              pushups: Number(f.get("pushups")),
              muscleups: Number(f.get("muscleups")),
              needsDiscussion: f.get("needsDiscussion") === "on",
              aiConsent: f.get("aiConsent") === "on",
            };
            try {
              const result = await api<{
                id: string;
                placement: Intake["placement"];
              }>("/training-intakes", "POST", answers);
              setItems((old) => [
                { ...result, plan: null, sent_at: null },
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
                  What would you like to achieve?
                  <textarea
                    name="goal"
                    required
                    minLength={3}
                    maxLength={800}
                    rows={2}
                    placeholder="For example, build endurance and improve my pull-ups"
                  />
                </label>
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
                <label>
                  What equipment can you use?
                  <input
                    name="equipment"
                    required
                    minLength={2}
                    maxLength={500}
                    placeholder="Pull-up bar, dip bars, bands…"
                  />
                </label>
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
                    I need to discuss suitability, pain, injury or an unclear
                    answer with Josh. Please do not include medical details
                    here.
                  </span>
                </label>
              </fieldset>
              <fieldset disabled={busy || demo}>
                <legend>03 / The support you want</legend>
                {offers.map(([value, label, detail]) => (
                  <label className="training-offer" key={value}>
                    <input type="radio" name="offer" value={value} required />
                    <span>
                      <strong>{label}</strong>
                      <small>{detail}</small>
                    </span>
                  </label>
                ))}
                <label className="academy-checkbox">
                  <input name="aiConsent" type="checkbox" />
                  <span>
                    Optional: Josh may use an AI service (Groq) to prepare a
                    draft from my training answers. Josh reviews it before I
                    receive it. Leave this unchecked for manual review. Do not
                    enter medical or other sensitive personal details.
                  </span>
                </label>
              </fieldset>
              <p className="academy-help">
                This sends your details to Josh. It does not buy a package or
                reserve a coaching place. <a href="/privacy">Privacy policy</a>
              </p>
              <button className="academy-button" disabled={busy || demo}>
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
              {i.plan ? (
                <>
                  {i.version && i.version > 1 && (
                    <p className="academy-eyebrow">
                      Updated plan · version {i.version}
                    </p>
                  )}
                  {i.message && (
                    <blockquote className="plan-message preserve-lines">
                      {i.message}
                      <footer>Josh</footer>
                    </blockquote>
                  )}
                  <p className="preserve-lines">{i.plan}</p>
                  <a
                    className="academy-secondary"
                    href={`/api/training-intakes/${i.id}/plan.pdf`}
                    download
                  >
                    Download your plan (PDF) ↓
                  </a>
                </>
              ) : (
                <p role={i.late_notice_at ? "status" : undefined}>
                  {i.late_notice_at
                    ? `Your plan is taking longer than expected. Expect it by ${lateBy(i.late_notice_at)}.`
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
