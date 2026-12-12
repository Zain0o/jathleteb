import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import "./plan-reviews.css";
import { diffRows } from "./line-diff";
type Review = {
  intake_id: string;
  id: string | null;
  name: string;
  email: string;
  answers: Record<string, string | number | boolean>;
  placement: { level: string | null; reason: string; flag?: string };
  split?: { days: number; label: string; options: string[][] | null } | null;
  source_text: string;
  body: string;
  message: string;
  revision: number;
  approved_revision: number | null;
  sent_at: string | null;
  email_sent_at: string | null;
  late_notice_at: string | null;
  expected_by?: string;
  late?: boolean;
  goal_guidance?: string | null;
  delivered_version: number | null;
  next_update_due?: string | null;
  delivered_body: string | null;
  delivered_at: string | null;
};
type Data = { items: Review[]; aiReady: boolean };
export function PlanReviews() {
  const [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const load = async () => setData(await api<Data>("/admin/plan-reviews"));
  useEffect(() => {
    let active = true;
    void api<Data>("/admin/plan-reviews")
      .then((r) => {
        if (active) setData(r);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  async function run(
    path: string,
    body: unknown,
    method: "POST" | "PUT" = "POST",
  ) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await api(path, method, body);
      setStatus("Saved.");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const current = data?.items.find((i) => i.intake_id === selected);
  return (
    <section>
      <h2>PLAN REVIEWS</h2>
      <p>Training details → private draft → approve → send to account.</p>
      {!data?.aiReady && (
        <p className="academy-notice">
          AI drafting is off. Verify the free-tier account and data settings
          before enabling it. You can prepare and review plans manually.
        </p>
      )}
      {error && (
        <p className="academy-error" role="alert">
          {error}
        </p>
      )}
      {status && <p role="status">{status}</p>}
      {!data ? (
        <button
          className="academy-secondary"
          disabled={busy}
          onClick={() => void load().catch((e) => setError(e.message))}
        >
          Refresh requests
        </button>
      ) : !data.items.length ? (
        <p>
          No training requests yet. Customers can send their details from the
          programmes page.
        </p>
      ) : (
        <>
          <label className="academy-form">
            Customer request
            <select
              disabled={busy}
              value={selected ?? ""}
              onChange={(e) => {
                setSelected(e.target.value);
                setStatus("");
                setError("");
              }}
            >
              <option value="">Choose a request</option>
              {data.items.map((i) => (
                <option key={i.intake_id} value={i.intake_id}>
                  {i.placement.flag === "injury" ? "Review first · " : ""}
                  {i.late ? "⚠ Overdue · " : ""}
                  {i.name} · {i.answers.offer} ·{" "}
                  {i.sent_at
                    ? "Sent"
                    : i.approved_revision === i.revision && i.id
                      ? "Approved"
                      : i.id
                        ? "Draft"
                        : "New"}
                </option>
              ))}
            </select>
          </label>
          {current && (
            <div key={current.intake_id}>
              <div className="academy-form">
                <h3>{current.name}</h3>
                <p>{current.email}</p>
                {current.placement.flag === "injury" && (
                  <p role="alert" className="academy-error">
                    Injury or pain reported. Review this first. AI drafting is
                    switched off for this request.
                  </p>
                )}
                <p>{current.placement.reason}</p>
                {(current.expected_by || current.late) && (
                  <p
                    className={current.late ? "academy-error" : "academy-help"}
                  >
                    {current.late
                      ? current.expected_by
                        ? `Overdue: the customer sees “taking longer than expected”, with the plan expected by ${new Date(current.expected_by).toLocaleString("en-GB")}.`
                        : "Overdue: the late window has passed too. Send the plan, or a late notice to give a new time."
                      : `Paid. Due by ${new Date(current.expected_by!).toLocaleString("en-GB")}.`}
                  </p>
                )}
                {current.goal_guidance && (
                  <p className="academy-help">
                    <strong>Your goal notes:</strong> {current.goal_guidance}
                  </p>
                )}
                {current.split && (
                  <p className="academy-help">
                    Split for {current.split.days} training{" "}
                    {current.split.days === 1 ? "day" : "days"}:{" "}
                    <strong>{current.split.label}</strong>
                  </p>
                )}
                {!current.sent_at &&
                  !current.delivered_version &&
                  ["coaching", "customised"].includes(
                    String(current.answers.offer),
                  ) && (
                    <div className="academy-row">
                      <button
                        type="button"
                        className="academy-secondary"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            `/admin/training-intakes/${current.intake_id}/late`,
                            {},
                          )
                        }
                      >
                        {current.late_notice_at
                          ? "Send the late notice again"
                          : "Tell the customer it’s taking longer"}
                      </button>
                      <p className="academy-help">
                        {current.late_notice_at
                          ? `Told ${new Date(current.late_notice_at).toLocaleString("en-GB")} to expect it within 48 hours.`
                          : "Shows “taking longer than expected, expect it within 48 hours” in their account."}
                      </p>
                    </div>
                  )}
                <dl className="training-facts">
                  {Object.entries(current.answers).map(([key, value]) => (
                    <div key={key}>
                      <dt>
                        {(
                          {
                            goal: "Goal",
                            experience: "Experience",
                            equipment: "Equipment (older request)",
                            weighted: "Wants weighted calisthenics",
                            injury: "Injury or something stopping training",
                            injuryNote: "Injury details",
                            days: "Training days",
                            pullups: "Pull-ups",
                            dips: "Dips",
                            pushups: "Push-ups",
                            muscleups: "Muscle-ups",
                            needsDiscussion: "Suitability discussion requested",
                            aiConsent: "AI drafting permission",
                            offer: "Requested package",
                          } as Record<string, string>
                        )[key] ?? key}
                      </dt>
                      <dd>
                        {typeof value === "boolean"
                          ? value
                            ? "Yes"
                            : "No"
                          : value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
              {!current.id ? (
                ["coaching", "customised"].includes(
                  String(current.answers.offer),
                ) ? (
                  <form
                    className="academy-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void run("/admin/plan-reviews", {
                        intakeId: current.intake_id,
                        level: new FormData(e.currentTarget).get("level"),
                      });
                    }}
                  >
                    <label>
                      Source programme — confirm the level
                      <select
                        name="level"
                        defaultValue={current.placement.level ?? ""}
                        required
                      >
                        <option value="" disabled>
                          Choose after reviewing the answers
                        </option>
                        {["beginner", "intermediate", "advanced"].map((l) => (
                          <option key={l}>{l}</option>
                        ))}
                      </select>
                    </label>
                    <p>
                      The supplied PDFs are weekly templates. Review suitability
                      and missing information before drafting.
                    </p>
                    <button className="academy-button" disabled={busy}>
                      Open private draft
                    </button>
                  </form>
                ) : (
                  <p className="academy-notice">
                    This is a fixed programme request. Match the customer to the
                    published programme; do not create a personalised plan.
                  </p>
                )
              ) : (
                <ReviewEditor
                  key={`${current.id}:${current.revision}:${current.approved_revision}:${current.sent_at}:${current.email_sent_at}`}
                  row={current}
                  busy={busy}
                  aiReady={Boolean(data.aiReady)}
                  run={run}
                />
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
function ReviewEditor({
  row,
  busy,
  aiReady,
  run,
}: {
  row: Review;
  busy: boolean;
  aiReady: boolean;
  run: (path: string, body: unknown, method?: "POST" | "PUT") => Promise<void>;
}) {
  const [body, setBody] = useState(row.body),
    [message, setMessage] = useState(row.message),
    [feedback, setFeedback] = useState("");
  const dirty = body !== row.body || message !== row.message,
    root = `/admin/plan-reviews/${row.id}`;
  const act = (action: string) =>
    void run(`${root}/${action}`, { revision: row.revision });
  return (
    <>
      <PlanComparison
        before={
          row.delivered_version && !row.sent_at
            ? (row.delivered_body ?? "")
            : row.source_text
        }
        beforeLabel={
          row.delivered_version && !row.sent_at
            ? `Sent version ${row.delivered_version}`
            : "Original programme"
        }
        after={body}
        afterLabel={row.sent_at ? "Sent plan" : "Proposed plan"}
      />
      <div className="review-columns">
        <details className="academy-form">
          <summary>Original programme</summary>
          <pre className="review-source">{row.source_text}</pre>
        </details>
        <div className="academy-form">
          <h3>
            {row.sent_at
              ? `SENT PLAN · VERSION ${row.delivered_version ?? 1}`
              : row.delivered_version
                ? `UPDATE IN PROGRESS · VERSION ${row.delivered_version + 1}`
                : `PRIVATE DRAFT · REVISION ${row.revision}`}
          </h3>
          <label>
            Proposed plan and changes
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={20}
              maxLength={30000}
              disabled={busy || Boolean(row.sent_at)}
            />
          </label>
          <label>
            Message to the customer
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={5}
              maxLength={3000}
              disabled={busy || Boolean(row.sent_at)}
              placeholder="Shown above the plan in their account."
            />
          </label>
          {!row.sent_at && (
            <>
              <button
                type="button"
                className="academy-secondary"
                disabled={busy}
                onClick={() => setMessage(standardMessage(row))}
              >
                Use the standard message
              </button>
              <button
                className="academy-secondary"
                disabled={busy || !dirty || !body.trim()}
                onClick={() =>
                  void run(
                    root,
                    { revision: row.revision, body, message },
                    "PUT",
                  )
                }
              >
                Save changes
              </button>
              <p className="academy-help">
                Saving changes to the plan or message clears approval. Review
                the plan, progression, message and any unresolved questions
                before approving. Approving does not send anything.
              </p>
              <label>
                Instructions for the next AI draft
                <textarea
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  maxLength={2000}
                  rows={3}
                  disabled={busy}
                />
              </label>
              <button
                className="academy-secondary"
                disabled={
                  busy ||
                  dirty ||
                  !aiReady ||
                  !row.answers.aiConsent ||
                  Boolean(row.answers.needsDiscussion) ||
                  Boolean(row.answers.injury)
                }
                onClick={() =>
                  void run(`${root}/generate`, {
                    revision: row.revision,
                    feedback,
                  })
                }
              >
                {busy ? "Working…" : "Prepare AI draft for review"}
              </button>
              <div className="academy-row">
                <button
                  className="academy-secondary"
                  disabled={
                    busy ||
                    dirty ||
                    !body.trim() ||
                    row.approved_revision === row.revision
                  }
                  onClick={() => act("approve")}
                >
                  {row.approved_revision === row.revision
                    ? "This version is approved"
                    : "Approve this version"}
                </button>
                <button
                  className="academy-button"
                  disabled={
                    busy || dirty || row.approved_revision !== row.revision
                  }
                  onClick={() => act("send")}
                >
                  Send approved plan to account
                </button>
              </div>
              {row.answers.offer === "customised" && (
                <p className="academy-help">
                  Sending needs a confirmed £50 customised plan payment from
                  this customer that has not already delivered a plan.
                </p>
              )}
            </>
          )}
          {row.sent_at && (
            <>
              <p role="status">
                This version is in the customer’s account and cannot be edited.
              </p>
              {row.answers.offer === "coaching" && row.next_update_due && (
                <>
                  <p
                    role={isOverdue(row.next_update_due) ? "alert" : "status"}
                    className={
                      isOverdue(row.next_update_due) ? "academy-error" : ""
                    }
                  >
                    Coaching plans are updated every 4 weeks.{" "}
                    {isOverdue(row.next_update_due)
                      ? `This update was due on ${dueDate(row.next_update_due)}.`
                      : `Next update due ${dueDate(row.next_update_due)}.`}
                  </p>
                  <button
                    className="academy-secondary"
                    disabled={busy}
                    onClick={() => act("revise")}
                  >
                    {isOverdue(row.next_update_due)
                      ? "Start the updated version"
                      : "Start an updated version early"}
                  </button>
                </>
              )}
              <button
                className="academy-button"
                disabled={busy || Boolean(row.email_sent_at)}
                onClick={() => act("notify")}
              >
                {row.email_sent_at
                  ? "Email notification sent"
                  : "Email the customer their plan is ready"}
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}

const dueDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(iso));
const isOverdue = (iso: string) => new Date(iso).getTime() < Date.now();

// Neutral starting point until Josh supplies his own wording (TODO(Josh)).
function standardMessage(row: Review) {
  const first = row.name.split(" ")[0] || "there";
  return row.delivered_version
    ? `Hi ${first}, I’ve updated your plan based on your check-ins. The changes are in this version. Any questions, message me.`
    : `Hi ${first}, here’s your plan. I’ve set it up around your answers, your current reps and the days you can train. Start with week 1 and message me if anything feels off.`;
}

function PlanComparison({
  before,
  beforeLabel,
  after,
  afterLabel,
}: {
  before: string;
  beforeLabel: string;
  after: string;
  afterLabel: string;
}) {
  // Typing stays responsive: the comparison follows the text a moment later.
  const deferred = useDeferredValue(after);
  const rows = useMemo(() => diffRows(before, deferred), [before, deferred]);
  const changes = rows.filter((r) => r.changed).length;
  return (
    <details className="academy-form plan-compare" open>
      <summary>
        Compare side by side · {changes}{" "}
        {changes === 1 ? "changed line" : "changed lines"}
      </summary>
      <div
        className="plan-compare-table"
        role="table"
        aria-label="Plan comparison"
      >
        <div role="row" className="plan-compare-head">
          <span role="columnheader">{beforeLabel}</span>
          <span role="columnheader">{afterLabel}</span>
        </div>
        {rows.map((r, i) => (
          <div
            role="row"
            key={i}
            className={r.changed ? "plan-compare-changed" : undefined}
          >
            <span
              role="cell"
              className={r.changed && r.left !== null ? "removed" : undefined}
            >
              {r.left ?? ""}
            </span>
            <span
              role="cell"
              className={r.changed && r.right !== null ? "added" : undefined}
            >
              {r.right ?? ""}
            </span>
          </div>
        ))}
      </div>
    </details>
  );
}
