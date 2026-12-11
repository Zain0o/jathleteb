import { useEffect, useRef, useState } from "react";
import { PlanReviews } from "./PlanReviews";
import { levelNames } from "./LevelRetest";
import { api } from "./api";
import type { Checkin, Course, Lesson, Order } from "./types";
import { displayDate } from "./types";
// On phones the programme and lesson editors open below long lists, out of
// sight. Bring a newly opened editor into view unless it is already showing.
function useRevealWhenOpened<T extends HTMLElement>(key: string | null) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (key === null || !el) return;
    const top = el.getBoundingClientRect().top;
    if (top >= 0 && top < innerHeight * 0.6) return;
    el.scrollIntoView({
      block: "start",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }, [key]);
  return ref;
}
type Media = { id: string; original_name: string; mime: string; size: number };
type Student = {
  id: string;
  name: string;
  email: string;
  courses: number;
  completed: number;
  workouts: number;
  verified: boolean;
};
type AdminData = {
  courses: Course[];
  students: Student[];
  checkins: Checkin[];
  orders: Order[];
  media: Media[];
  support?: {
    id: string;
    topic: string;
    message: string;
    source: "customer" | "assistant";
    reply: string | null;
    replied_at: string | null;
    created_at: string;
    name: string;
    email: string;
  }[];
  waitlist?: {
    user_id: string;
    name: string;
    email: string;
    created_at: string;
    contacted_at: string | null;
  }[];
  coachingClients?: {
    id: string;
    user_id: string;
    name: string;
    email: string;
    plan: "four-week" | "twelve-week";
    weeks: number;
    trainingWeek: number;
    repeats: number;
    canRepeat: boolean;
    endsAt: string;
  }[];
  retests?: {
    id: string;
    source: "programme" | "coaching";
    name: string;
    email: string;
    from_level: keyof typeof levelNames | null;
    result_level: keyof typeof levelNames;
    outcome: "move-up" | "stay" | "review";
    pullups: number;
    dips: number;
    pushups: number;
    muscleups: number;
    created_at: string;
    handled_at: string | null;
  }[];
  limits?: { mediaMaxMb: number };
};
const blankCourse = {
  title: "",
  level: "beginner",
  description: "",
  image: "/images/training-parallettes.webp",
  sample: true,
  coaching: true,
  published: false,
  price_id: null,
};
export function Admin() {
  const [data, setData] = useState<AdminData | null>(null),
    [tab, setTab] = useState("Courses"),
    [error, setError] = useState(""),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  // An older API without published limits keeps the original ceiling.
  const mediaMaxMb = data?.limits?.mediaMaxMb ?? 500;
  const [editing, setEditing] = useState<Course | null>(null),
    [creating, setCreating] = useState(false),
    [lessons, setLessons] = useState<Lesson[]>([]),
    [lessonsLoading, setLessonsLoading] = useState(false),
    [lessonsError, setLessonsError] = useState(""),
    [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
  const courseRequest = useRef(0);
  const courseEditor = useRevealWhenOpened<HTMLDivElement>(
    editing ? editing.id : creating ? "new" : null,
  );
  const lessonEditor = useRevealWhenOpened<HTMLFormElement>(
    editingLesson ? editingLesson.id || "new-lesson" : null,
  );
  const positions = new Set(lessons.map((lesson) => lesson.position));
  const afterLastPosition = Math.max(-1, ...positions) + 1;
  const nextLessonPosition =
    afterLastPosition <= 1000
      ? afterLastPosition
      : Array.from({ length: 1001 }, (_, position) => position).find(
          (position) => !positions.has(position),
        );
  const load = async () => setData(await api<AdminData>("/admin"));
  useEffect(() => {
    void load().catch((e) => setError(e.message));
    return () => {
      courseRequest.current += 1;
    };
  }, []);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await fn();
      await load();
      setStatus("Saved.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function editCourse(course: Course) {
    const request = ++courseRequest.current;
    setEditing(course);
    setCreating(false);
    setEditingLesson(null);
    setLessons([]);
    setLessonsError("");
    setLessonsLoading(true);
    try {
      const result = await api<{ lessons: Lesson[] }>(`/courses/${course.id}`);
      if (request === courseRequest.current) setLessons(result.lessons);
    } catch (e) {
      if (request === courseRequest.current)
        setLessonsError((e as Error).message);
    } finally {
      if (request === courseRequest.current) setLessonsLoading(false);
    }
  }
  return (
    <>
      <div className="academy-heading">
        <h1>
          THE COACH STUDIO<span>.</span>
        </h1>
        <p>Build the programmes. Support the people doing the work.</p>
      </div>
      <div
        className="academy-filters coach-studio-tabs"
        aria-label="Coach studio sections"
      >
        {[
          "Courses",
          "Plan reviews",
          "Students",
          "Check-ins",
          "Messages",
          "Purchases",
          "Media",
        ].map((t) => (
          <button
            key={t}
            disabled={busy}
            onClick={() => setTab(t)}
            aria-pressed={tab === t}
          >
            {t}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="academy-error">
          {error}
        </p>
      )}
      {status && (
        <p role="status" className="academy-success">
          {status}
        </p>
      )}
      {!data ? (
        <p>Loading the coach studio…</p>
      ) : (
        <>
          {tab === "Plan reviews" && <PlanReviews />}
          {tab === "Courses" && (
            <>
              <div className="academy-row">
                <h2>YOUR PROGRAMMES</h2>
                <button
                  className="academy-button"
                  disabled={busy}
                  onClick={() => {
                    courseRequest.current += 1;
                    setEditing(null);
                    setCreating(true);
                    setEditingLesson(null);
                    setLessons([]);
                    setLessonsLoading(false);
                    setLessonsError("");
                  }}
                >
                  + New programme
                </button>
              </div>
              <div className="admin-course-list">
                {data.courses.map((c) => (
                  <button
                    key={c.id}
                    disabled={busy}
                    onClick={() => void editCourse(c)}
                  >
                    <span>
                      <strong>{c.title}</strong>
                      <small>
                        {c.level} · {c.published ? "Published" : "Draft"} ·{" "}
                        {c.programme_key
                          ? "12-week programme"
                          : c.sample
                            ? "Sample"
                            : "Paid"}
                      </small>
                    </span>
                    <span>Edit programme</span>
                  </button>
                ))}
              </div>
              {(editing || creating) && (
                <div
                  className="academy-two-columns admin-editor"
                  ref={courseEditor}
                >
                  <form
                    className="academy-form"
                    key={editing?.id ?? "new"}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void run(async () => {
                        const body = {
                          title: f.get("title"),
                          level: f.get("level"),
                          description: f.get("description"),
                          image: f.get("image"),
                          sample: f.has("sample"),
                          coaching: false,
                          published: f.has("published"),
                          price_id: f.get("price_id") || null,
                        };
                        const result = await api<{ id?: string }>(
                          editing
                            ? `/admin/courses/${editing.id}`
                            : "/admin/courses",
                          editing ? "PUT" : "POST",
                          body,
                        );
                        setCreating(false);
                        await editCourse({
                          ...body,
                          id: editing?.id ?? result.id!,
                          programme_key: editing?.programme_key ?? null,
                        } as Course);
                      });
                    }}
                  >
                    <h2>{editing ? "EDIT PROGRAMME" : "NEW PROGRAMME"}</h2>
                    <label>
                      Title
                      <input
                        name="title"
                        defaultValue={editing?.title}
                        required
                        maxLength={120}
                      />
                    </label>
                    <label>
                      Level
                      <select
                        name="level"
                        defaultValue={editing?.level ?? blankCourse.level}
                      >
                        {["beginner", "intermediate", "advanced", "any"].map(
                          (l) => (
                            <option key={l} value={l}>
                              {l === "any"
                                ? "Any level"
                                : l[0].toUpperCase() + l.slice(1)}
                            </option>
                          ),
                        )}
                      </select>
                    </label>
                    <label>
                      Description
                      <textarea
                        name="description"
                        defaultValue={editing?.description}
                        minLength={10}
                        maxLength={5000}
                        required
                      />
                    </label>
                    <label>
                      Cover
                      <select
                        name="image"
                        defaultValue={editing?.image ?? blankCourse.image}
                      >
                        <option value="/images/training-parallettes.webp">
                          Parallel bars
                        </option>
                        <option value="/images/training-bars.webp">
                          Training bars
                        </option>
                        <option value="/images/athlete.webp">Handstand</option>
                        <option value="/images/course-beginner-court-1280.webp">
                          Court · parallettes
                        </option>
                        <option value="/images/course-intermediate-court-1280.webp">
                          Court · rings
                        </option>
                        <option value="/images/course-advanced-court-1280.webp">
                          Court · pull-up bar
                        </option>
                      </select>
                    </label>
                    <label>
                      Stripe Price ID
                      <input
                        name="price_id"
                        defaultValue={editing?.price_id ?? ""}
                        placeholder="Only needed for paid programmes"
                        pattern="price_[A-Za-z0-9]+"
                      />
                    </label>
                    <label className="academy-checkbox">
                      <input
                        name="sample"
                        type="checkbox"
                        defaultChecked={editing?.sample ?? true}
                        disabled={Boolean(editing?.programme_key)}
                      />
                      {editing?.programme_key
                        ? "12-week programmes are always paid. Add a Stripe Price ID, then publish."
                        : "Sample programme (free enrolment)"}
                    </label>
                    <label className="academy-checkbox">
                      <input
                        name="published"
                        type="checkbox"
                        defaultChecked={editing?.published ?? false}
                      />
                      Published
                    </label>
                    <button disabled={busy} className="academy-button">
                      Save programme
                    </button>
                  </form>
                  <section>
                    <h2>LESSONS</h2>
                    {editing && lessonsLoading ? (
                      <p role="status">Loading lessons…</p>
                    ) : editing && lessonsError ? (
                      <>
                        <p role="alert" className="academy-error">
                          {lessonsError}
                        </p>
                        <button
                          className="academy-secondary"
                          disabled={busy}
                          onClick={() => void editCourse(editing)}
                        >
                          Retry loading lessons
                        </button>
                      </>
                    ) : editing ? (
                      <>
                        <div className="admin-course-list">
                          {lessons.map((l) => (
                            <button
                              key={l.id}
                              disabled={busy}
                              onClick={() => setEditingLesson(l)}
                            >
                              <strong>
                                {l.position + 1}. {l.title}
                              </strong>
                              <span>Edit</span>
                            </button>
                          ))}
                        </div>
                        <button
                          className="academy-secondary"
                          disabled={busy || nextLessonPosition === undefined}
                          onClick={() =>
                            nextLessonPosition !== undefined &&
                            setEditingLesson({
                              id: "",
                              course_id: editing.id,
                              title: "",
                              position: nextLessonPosition,
                              body: "",
                              video_id: null,
                              resource_id: null,
                              completed: false,
                            })
                          }
                        >
                          + Add lesson
                        </button>
                        {nextLessonPosition === undefined && (
                          <p>All 1,001 lesson positions are in use.</p>
                        )}
                        {editingLesson && (
                          <form
                            className="academy-form admin-lesson-editor"
                            ref={lessonEditor}
                            key={editingLesson.id || "new-lesson"}
                            onSubmit={(e) => {
                              e.preventDefault();
                              const f = new FormData(e.currentTarget);
                              void run(async () => {
                                await api(
                                  editingLesson.id
                                    ? `/admin/lessons/${editingLesson.id}`
                                    : `/admin/courses/${editing.id}/lessons`,
                                  editingLesson.id ? "PUT" : "POST",
                                  {
                                    title: f.get("title"),
                                    body: f.get("body"),
                                    position: Number(f.get("position")),
                                    video_id: f.get("video_id") || null,
                                    resource_id: f.get("resource_id") || null,
                                  },
                                );
                                await editCourse(editing);
                                setEditingLesson(null);
                              });
                            }}
                          >
                            <h3>LESSON EDITOR</h3>
                            <label>
                              Title
                              <input
                                name="title"
                                defaultValue={editingLesson.title}
                                required
                                maxLength={120}
                              />
                            </label>
                            <label>
                              Order (starts at 0)
                              <input
                                name="position"
                                type="number"
                                min="0"
                                max="1000"
                                defaultValue={editingLesson.position}
                                required
                              />
                            </label>
                            <label>
                              Lesson notes
                              <textarea
                                name="body"
                                rows={8}
                                defaultValue={editingLesson.body}
                                required
                                maxLength={30000}
                              />
                            </label>
                            <label>
                              Video
                              <select
                                name="video_id"
                                defaultValue={editingLesson.video_id ?? ""}
                              >
                                <option value="">No video</option>
                                {editingLesson.video_id &&
                                  !data.media.some(
                                    (m) => m.id === editingLesson.video_id,
                                  ) && (
                                    <option value={editingLesson.video_id}>
                                      Current video (outside recent uploads)
                                    </option>
                                  )}
                                {data.media
                                  .filter((m) => m.mime.startsWith("video/"))
                                  .map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {m.original_name}
                                    </option>
                                  ))}
                              </select>
                            </label>
                            <label>
                              PDF resource
                              <select
                                name="resource_id"
                                defaultValue={editingLesson.resource_id ?? ""}
                              >
                                <option value="">No PDF</option>
                                {editingLesson.resource_id &&
                                  !data.media.some(
                                    (m) => m.id === editingLesson.resource_id,
                                  ) && (
                                    <option value={editingLesson.resource_id}>
                                      Current PDF (outside recent uploads)
                                    </option>
                                  )}
                                {data.media
                                  .filter((m) => m.mime === "application/pdf")
                                  .map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {m.original_name}
                                    </option>
                                  ))}
                              </select>
                            </label>
                            <button disabled={busy} className="academy-button">
                              Save lesson
                            </button>
                          </form>
                        )}
                      </>
                    ) : (
                      <p>Save the programme first, then add lessons.</p>
                    )}
                  </section>
                </div>
              )}
            </>
          )}
          {tab === "Students" && (
            <>
              <h2>STUDENTS</h2>
              <div
                className="academy-table-wrap"
                role="region"
                aria-label="Students"
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Programmes</th>
                      <th>Lessons completed</th>
                      <th>Workouts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.students.map((s) => (
                      <tr key={s.id}>
                        <th>{s.name}</th>
                        <td>
                          {s.email}
                          {!s.verified && " · unverified"}
                        </td>
                        <td>{s.courses}</td>
                        <td>{s.completed}</td>
                        <td>{s.workouts}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!data.students.length && <p>No students have registered yet.</p>}
              <form
                className="academy-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void run(async () => {
                    await api("/admin/enrolments", "PATCH", {
                      userId: f.get("userId"),
                      courseId: f.get("courseId"),
                      active: f.get("active") === "true",
                    });
                  });
                }}
              >
                <h3>MANAGE EXISTING ACCESS</h3>
                <label>
                  Student
                  <select name="userId" required>
                    {data.students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} — {s.email}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Programme
                  <select name="courseId">
                    {data.courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Access
                  <select name="active">
                    <option value="false">Suspend existing enrolment</option>
                    <option value="true">Resume existing enrolment</option>
                  </select>
                </label>
                <button
                  disabled={busy || !data.students.length}
                  className="academy-button"
                >
                  Update access
                </button>
              </form>
            </>
          )}
          {tab === "Check-ins" && (
            <section className="academy-history">
              <h2>STUDENT CHECK-INS</h2>
              {data.checkins.length ? (
                data.checkins.map((c) => (
                  <article key={c.id}>
                    <h3>{c.name}</h3>
                    <time>Week of {displayDate(c.week)}</time>
                    <p className="preserve-lines">{c.message}</p>
                    <form
                      className="academy-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        void run(async () => {
                          await api(`/admin/checkins/${c.id}`, "PUT", {
                            feedback: f.get("feedback"),
                          });
                        });
                      }}
                    >
                      <label>
                        Your feedback
                        <textarea
                          name="feedback"
                          defaultValue={c.feedback}
                          required
                          maxLength={5000}
                        />
                      </label>
                      <div className="academy-row">
                        <button disabled={busy} className="academy-button">
                          Save feedback
                        </button>
                        {!c.replied_at && (
                          <button
                            type="button"
                            className="academy-secondary"
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                await api(
                                  `/admin/checkins/${c.id}/late`,
                                  "POST",
                                  {},
                                );
                              })
                            }
                          >
                            {c.late_notice_at
                              ? "Late notice sent · send again"
                              : "Tell them it’s taking longer"}
                          </button>
                        )}
                      </div>
                    </form>
                  </article>
                ))
              ) : (
                <p>No check-ins to review yet.</p>
              )}
            </section>
          )}
          {tab === "Messages" && (
            <section className="academy-history">
              <h2>MESSAGES TO JOSH</h2>
              <p>
                Wrong-level, plan-change, refund and coaching messages from
                customers or handed over by the site assistant. Unanswered
                messages come first.
              </p>
              {data.support?.length ? (
                data.support.map((m) => (
                  <article key={m.id}>
                    <h3>
                      {m.name} ·{" "}
                      {(
                        {
                          "wrong-level": "Wrong level",
                          "plan-change": "Plan change",
                          refund: "Refund or cancellation",
                          coaching: "Online coaching",
                          question: "Question",
                        } as Record<string, string>
                      )[m.topic] ?? m.topic}
                    </h3>
                    <time>
                      {displayDate(m.created_at)}
                      {m.source === "assistant"
                        ? " · via the site assistant"
                        : ""}
                    </time>
                    <p className="preserve-lines">{m.message}</p>
                    <form
                      className="academy-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        void run(async () => {
                          await api(`/admin/support/${m.id}`, "PUT", {
                            reply: f.get("reply"),
                          });
                        });
                      }}
                    >
                      <label>
                        Your reply (shown in their account)
                        <textarea
                          name="reply"
                          defaultValue={m.reply ?? ""}
                          required
                          maxLength={3000}
                        />
                      </label>
                      <button disabled={busy} className="academy-button">
                        {m.reply ? "Update reply" : "Send reply"}
                      </button>
                    </form>
                  </article>
                ))
              ) : (
                <p>No messages yet.</p>
              )}
            </section>
          )}
          {tab === "Purchases" && (
            <>
              <h2>COACHING CLIENTS</h2>
              <p>
                Clients on a current 4- or 12-week block. Repeating a week moves
                a client’s training week back by one without extending their
                access. Your rule: if someone misses a week or more, or has been
                ill, they repeat their last week with fewer reps and build back
                up; if pain or injury is the issue, lower the volume first.
                Start an updated plan version in Plan reviews to lower their
                reps. No reason is recorded here.
              </p>
              {data.coachingClients?.length ? (
                <div
                  className="academy-table-wrap"
                  role="region"
                  aria-label="Coaching clients"
                  tabIndex={0}
                >
                  <table>
                    <thead>
                      <tr>
                        <th>Client</th>
                        <th>Block</th>
                        <th>Training week</th>
                        <th>Weeks repeated</th>
                        <th>Ends</th>
                        <th>Repeat a week</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.coachingClients.map((c) => (
                        <tr key={c.id}>
                          <td>
                            {c.name}
                            <br />
                            <span className="academy-help">{c.email}</span>
                          </td>
                          <td>{c.weeks}-week</td>
                          <td>
                            Week {c.trainingWeek} of {c.weeks}
                          </td>
                          <td>{c.repeats}</td>
                          <td>{displayDate(c.endsAt)}</td>
                          <td>
                            <div className="academy-row">
                              <button
                                type="button"
                                className="academy-secondary"
                                disabled={busy || !c.canRepeat}
                                onClick={() => {
                                  if (
                                    !confirm(
                                      `Have ${c.name} repeat their last week? They go back to week ${Math.max(1, c.trainingWeek - 1)}.`,
                                    )
                                  )
                                    return;
                                  void run(async () => {
                                    await api(
                                      `/admin/coaching/orders/${c.id}/repeat-week`,
                                      "POST",
                                      {},
                                    );
                                  });
                                }}
                              >
                                Repeat last week
                              </button>
                              {c.repeats > 0 && (
                                <button
                                  type="button"
                                  className="academy-secondary"
                                  disabled={busy}
                                  onClick={() =>
                                    void run(async () => {
                                      await api(
                                        `/admin/coaching/orders/${c.id}/repeat-week`,
                                        "DELETE",
                                      );
                                    })
                                  }
                                >
                                  Undo last repeat
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>No clients are on a current coaching block.</p>
              )}
              <h2>RETESTS AFTER WEEK 12</h2>
              <p>
                Customers retest after week 12 with the same four answers as the
                quiz. If most now fall in a higher level they move up. Nothing
                changes automatically: swap their programme or start their next
                plan yourself, then mark the retest handled.
              </p>
              {data.retests?.length ? (
                <div
                  className="academy-table-wrap"
                  role="region"
                  aria-label="Retests after week 12"
                  tabIndex={0}
                >
                  <table>
                    <thead>
                      <tr>
                        <th>Customer</th>
                        <th>Plan</th>
                        <th>Pull-ups / dips / push-ups / muscle-ups</th>
                        <th>Level</th>
                        <th>Sent</th>
                        <th>Handled</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.retests.map((r) => (
                        <tr key={r.id}>
                          <td>
                            {r.name}
                            <br />
                            <span className="academy-help">{r.email}</span>
                          </td>
                          <td>
                            {r.source === "programme"
                              ? "12-week programme"
                              : "12-week coaching"}
                          </td>
                          <td>
                            {r.pullups} / {r.dips} / {r.pushups} / {r.muscleups}
                          </td>
                          <td>
                            {r.from_level ? levelNames[r.from_level] : "?"} →{" "}
                            {levelNames[r.result_level]} (
                            {r.outcome === "move-up"
                              ? "moves up"
                              : r.outcome === "stay"
                                ? "stays"
                                : "you place them"}
                            )
                          </td>
                          <td>{displayDate(r.created_at)}</td>
                          <td>
                            {r.handled_at ? (
                              displayDate(r.handled_at)
                            ) : (
                              <button
                                type="button"
                                className="academy-secondary"
                                disabled={busy}
                                onClick={() =>
                                  void run(async () => {
                                    await api(
                                      `/admin/retests/${r.id}/handled`,
                                      "POST",
                                      {},
                                    );
                                  })
                                }
                              >
                                Mark handled
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>No retests yet.</p>
              )}
              <h2>COACHING WAITING LIST</h2>
              <p>
                People who asked for a coaching place while coaching was full.
                Contact them yourself when a place opens, then mark them as
                contacted.
              </p>
              {data.waitlist?.length ? (
                <div
                  className="academy-table-wrap"
                  role="region"
                  aria-label="Coaching waiting list"
                  tabIndex={0}
                >
                  <table>
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Email</th>
                        <th>Joined</th>
                        <th>Contacted</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.waitlist.map((w) => (
                        <tr key={w.user_id}>
                          <td>{w.name}</td>
                          <td>{w.email}</td>
                          <td>{displayDate(w.created_at)}</td>
                          <td>
                            {w.contacted_at ? (
                              displayDate(w.contacted_at)
                            ) : (
                              <button
                                type="button"
                                className="academy-secondary"
                                disabled={busy}
                                onClick={() =>
                                  void run(async () => {
                                    await api(
                                      `/admin/coaching/waitlist/${w.user_id}/contacted`,
                                      "POST",
                                      {},
                                    );
                                  })
                                }
                              >
                                Mark contacted
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>Nobody is waiting.</p>
              )}
              <h2>PURCHASES</h2>
              <p>
                Payments are confirmed by Stripe webhooks. Refunds and disputes
                are managed in Stripe and reflected here. The times below are
                evidence for Josh's refund decisions: first programme open,
                first PDF download and, for a £50 plan, when it reached the
                account and when its PDF was downloaded.
              </p>
              <div
                className="academy-table-wrap"
                role="region"
                aria-label="Purchases"
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Programme</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Date</th>
                      <th>Opened or downloaded</th>
                      <th>Level swap</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.orders.map((o) => (
                      <tr key={o.id}>
                        <td>{o.name}</td>
                        <td>{o.title}</td>
                        <td>
                          {o.amount === null
                            ? "Pending"
                            : new Intl.NumberFormat("en-GB", {
                                style: "currency",
                                currency: o.currency ?? "GBP",
                              }).format(o.amount / 100)}
                        </td>
                        <td>{o.status}</td>
                        <td>{displayDate(o.created_at)}</td>
                        <td>
                          {o.product === "customised"
                            ? `In account: ${o.plan_sent_at ? displayDate(o.plan_sent_at) : "Not yet"} · PDF: ${o.plan_downloaded_at ? displayDate(o.plan_downloaded_at) : "Not yet"}`
                            : o.first_opened_at
                              ? displayDate(o.first_opened_at)
                              : o.product === "programme" ||
                                  o.product === "routine"
                                ? "Not yet"
                                : "—"}
                        </td>
                        <td>
                          {o.product === "programme" && o.status === "paid" ? (
                            <form
                              className="academy-row"
                              onSubmit={(e) => {
                                e.preventDefault();
                                const to = new FormData(e.currentTarget).get(
                                  "to",
                                );
                                void run(async () => {
                                  await api("/admin/programme-swaps", "POST", {
                                    userId: o.user_id,
                                    fromCourseId:
                                      o.current_course_id ?? o.course_id,
                                    toCourseId: to,
                                  });
                                });
                              }}
                            >
                              <label>
                                <span className="sr-only">
                                  Swap {o.name} to
                                </span>
                                <select name="to" required defaultValue="">
                                  <option value="" disabled>
                                    {o.current_title
                                      ? `Now: ${o.current_title}`
                                      : "Free swap to…"}
                                  </option>
                                  {data.courses
                                    .filter(
                                      (c) =>
                                        c.programme_key &&
                                        c.published &&
                                        c.id !==
                                          (o.current_course_id ?? o.course_id),
                                    )
                                    .map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.title}
                                      </option>
                                    ))}
                                </select>
                              </label>
                              <button
                                className="academy-secondary"
                                disabled={busy}
                              >
                                Swap free
                              </button>
                            </form>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!data.orders.length && (
                <p>No purchases yet. Sample enrolments are not purchases.</p>
              )}
            </>
          )}
          {tab === "Media" && (
            <>
              <form
                className="academy-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const file = new FormData(form).get("file");
                  // Refuse oversized files before spending minutes uploading.
                  if (
                    file instanceof File &&
                    file.size > mediaMaxMb * 1024 * 1024
                  ) {
                    setStatus("");
                    setError(
                      `${file.name} is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is ${mediaMaxMb} MB per file; export a smaller version or split the lesson.`,
                    );
                    return;
                  }
                  void run(async () => {
                    await api("/admin/media", "POST", new FormData(form));
                    form.reset();
                  });
                }}
              >
                <h2>PRIVATE MEDIA LIBRARY</h2>
                <p>
                  Upload an MP4, WebM or PDF, then attach it in the lesson
                  editor. Files require an active enrolment to access.
                </p>
                <label>
                  Video or PDF
                  <input
                    type="file"
                    name="file"
                    accept="video/mp4,video/webm,application/pdf"
                    required
                  />
                </label>
                <p className="academy-help">
                  Maximum {mediaMaxMb} MB per file. Only upload content you have
                  permission to publish.
                </p>
                <button disabled={busy} className="academy-button">
                  {busy ? "Uploading…" : "Upload file"}
                </button>
              </form>
              <div
                className="academy-table-wrap"
                role="region"
                aria-label="Uploaded media"
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th>File</th>
                      <th>Type</th>
                      <th>Size</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!data.media.length && (
                      <tr>
                        <td colSpan={3}>
                          No files yet. Uploaded videos and PDFs appear here,
                          ready to attach to a lesson.
                        </td>
                      </tr>
                    )}
                    {data.media.map((m) => (
                      <tr key={m.id}>
                        <th>{m.original_name}</th>
                        <td>{m.mime}</td>
                        <td>{(Number(m.size) / 1024 / 1024).toFixed(1)} MB</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
