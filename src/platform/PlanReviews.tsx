import { useEffect, useState } from "react";
import { api } from "./api";
import "./plan-reviews.css";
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
  revision: number;
  approved_revision: number | null;
  sent_at: string | null;
  email_sent_at: string | null;
  late_notice_at: string | null;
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
                {current.split && (
                  <p className="academy-help">
                    Split for {current.split.days} training{" "}
                    {current.split.days === 1 ? "day" : "days"}:{" "}
                    <strong>{current.split.label}</strong>
                  </p>
                )}
                {!current.sent_at &&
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
    [feedback, setFeedback] = useState("");
  const dirty = body !== row.body,
    root = `/admin/plan-reviews/${row.id}`;
  const act = (action: string) =>
    void run(`${root}/${action}`, { revision: row.revision });
  return (
    <>
      <div className="review-columns">
        <details className="academy-form" open>
          <summary>Original programme and corrections</summary>
          <pre className="review-source">{row.source_text}</pre>
        </details>
        <div className="academy-form">
          <h3>
            {row.sent_at
              ? "SENT PLAN"
              : `PRIVATE DRAFT · VERSION ${row.revision}`}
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
          {!row.sent_at && (
            <>
              <button
                className="academy-secondary"
                disabled={busy || !dirty || !body.trim()}
                onClick={() =>
                  void run(root, { revision: row.revision, body }, "PUT")
                }
              >
                Save changes
              </button>
              <p className="academy-help">
                Saving changes clears approval. Review the plan, progression and
                any unresolved questions before approving.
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
