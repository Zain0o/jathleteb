import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { api, ApiError, setCsrf, setUnauthorizedHandler } from "./api";
import type {
  Course,
  Dashboard as Data,
  Lesson,
  Programme,
  User,
  Workout,
  Skill,
  Checkin,
} from "./types";
import { emptyDashboard } from "./types";
import { sampleCourses, sampleLessons } from "./sample";
import { Shell } from "./Shell";
import { TrainingIntake } from "./TrainingIntake";
import { Dashboard } from "./Dashboard";
import { Courses } from "./Courses";
import { CoursePlayer } from "./CoursePlayer";
import { ProgrammeView, programmeSelection } from "./ProgrammeView";
import { Trial } from "./Trial";
import { SiteAssistant } from "./SiteAssistant";
import { SupportForm } from "./SupportForm";
import "./programme.css";
import { Workouts, Progress, Checkins } from "./Tracking";
import {
  Auth,
  Account,
  INVALID_LINK_MESSAGE,
  isAuthMode,
  isValidLinkToken,
  type AuthMode,
} from "./Auth";
import type { MfaSession } from "./CoachSecurity";
import "./platform.css";
import "./learning.css";
import { StatusToast, WorkspaceSkeleton } from "./ui/WorkspaceFeedback";
import { ResetProgress } from "./ui/ResetProgress";
import { BrandLoader } from "../components/BrandLoader";
import { workspacePages } from "./ui/navigation";
import { LearningBoot } from "../components/LearningBoot";
import { ChunkBoundary } from "./ui/ChunkBoundary";
// Coach-only screens load on demand so learners never download the studio,
// the authenticator setup or its QR code library.
const Admin = lazy(() =>
  import("./Admin").then((module) => ({ default: module.Admin })),
);
const CoachSecurity = lazy(() =>
  import("./CoachSecurity").then((module) => ({
    default: module.CoachSecurity,
  })),
);
const authTitles: Record<AuthMode, string> = {
  login: "Sign in",
  register: "Create your account",
  forgot: "Reset your password",
  reset: "Choose a new password",
  verify: "Verify your email",
};
const authDescriptions: Record<AuthMode, string> = {
  login:
    "Sign in to your JATHLETEB learning account to open your programme, training log and check-ins.",
  register:
    "Create a JATHLETEB learning account to follow Josh’s programmes, log workouts and check in.",
  forgot: "Request a password reset link for your JATHLETEB learning account.",
  reset: "Choose a new password for your JATHLETEB learning account.",
  verify: "Verify your email address for your JATHLETEB learning account.",
};
// Matches the server's order: newest day first, then the most recently added
// record, which the stable sort keeps ahead of earlier ones from that day.
const newestFirst = <T extends { day: string }>(records: T[]) =>
  [...records].sort((a, b) => b.day.localeCompare(a.day));
const sampleUser: User = {
  id: "sample",
  name: "Alex",
  email: "alex@example.invalid",
  role: "student",
  verified: false,
};
export function Platform() {
  const authRevision = useRef(0),
    workspaceRequest = useRef(0),
    courseRequest = useRef(0),
    userRef = useRef<User | null>(null),
    sessionChannel = useRef<BroadcastChannel | null>(null),
    // The path focus was last managed for. A cold load leaves focus at the
    // document start so the skip link and rail stay first in tab order.
    focusedPath = useRef<string | null>(null);
  const dismissMessage = useCallback(() => setMessage(""), []);
  const [path, setPath] = useState(location.pathname.replace(/\/$/, "")),
    [query, setQuery] = useState(location.search),
    [user, setUser] = useState<User | null>(null),
    [ready, setReady] = useState(false),
    [courses, setCourses] = useState<Course[] | null>(null),
    [data, setData] = useState<Data>(emptyDashboard),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [verificationEmail, setVerificationEmail] = useState<
      "sent" | "failed" | null
    >(null),
    [devLink, setDevLink] = useState<string | undefined>(),
    [busy, setBusy] = useState(false);
  userRef.current = user;
  const clearSignedIn = useCallback(() => {
    userRef.current = null;
    authRevision.current++;
    setUser(null);
    setCsrf(null);
    setData(emptyDashboard);
    setCourseData(null);
    setCourses(null);
    setDevLink(undefined);
    setCoachRecoveryCodes([]);
    setVerificationEmail(null);
    setError("");
    setMessage("");
  }, []);
  const sessionEnded = useCallback(() => {
    if (userRef.current) clearSignedIn();
  }, [clearSignedIn]);
  function notifySessionEnded() {
    try {
      sessionChannel.current?.postMessage({ type: "signed-out" });
    } catch {
      /* Storage events still carry the notice. */
    }
    try {
      localStorage.setItem("jathleteb:session-ended", String(Date.now()));
    } catch {
      /* Focus and 401 checks still catch a stale tab. */
    }
  }
  // Carry only an explicitly selected guest question through this tab’s
  // sign-in flow. Keep the text out of URLs, browser storage and server logs.
  const [handoffQuestion, setHandoffQuestion] = useState<string | null>(null);
  useEffect(() => {
    if (path !== "/learn/login" && path !== "/learn/register")
      setHandoffQuestion(null);
  }, [path]);
  const [coachRecoveryCodes, setCoachRecoveryCodes] = useState<string[]>([]);
  const needsCoachSecurity = Boolean(user?.mfa?.required && !user.mfa.verified);
  const demo = path.startsWith("/learn/demo"),
    prefix = demo ? "/learn/demo" : "/learn";
  const [demoData, setDemoData] = useState<Data>({
      ...emptyDashboard,
      courses: [{ ...sampleCourses[0], total: 4, completed: 0 }],
    }),
    [demoComplete, setDemoComplete] = useState<string[]>([]),
    [demoProgressRevision, setDemoProgressRevision] = useState(0);
  const [remoteCourseData, setCourseData] = useState<{
    course: Course;
    programme?: Programme | null;
    exerciseVideos?: Record<string, string>;
    lessons: Lesson[];
    progressRevision: number;
  } | null>(null);
  const workspace = demo
    ? {
        ...demoData,
        courses: demoData.courses.map((course) => ({
          ...course,
          outline: sampleLessons(course.id).map((lesson) => ({
            id: lesson.id,
            title: lesson.title,
            completed: demoComplete.includes(lesson.id),
          })),
        })),
      }
    : data;
  const mode = path.slice(prefix.length).split("/").filter(Boolean)[0] ?? "";
  const courseId = mode === "course" ? path.split("/").at(-1) : undefined;
  const sampleCourse = demo
    ? sampleCourses.find((c) => c.id === courseId)
    : undefined;
  // All sample lessons are available on the first render, including deep links.
  const courseData = demo
    ? sampleCourse && {
        course: sampleCourse,
        progressRevision: demoProgressRevision,
        lessons: sampleLessons(sampleCourse.id).map((lesson) => ({
          ...lesson,
          completed: demoComplete.includes(lesson.id),
        })),
      }
    : remoteCourseData?.course.id === courseId
      ? remoteCourseData
      : null;
  // Each view names itself so history, tabs and screen readers can tell
  // workspace pages apart.
  const pageTitle =
    (needsCoachSecurity || mode === "security"
      ? "Coach security"
      : undefined) ??
    (isAuthMode(mode) ? authTitles[mode] : undefined) ??
    (mode === "assistant"
      ? "Ask JathleteB"
      : mode === "trial"
        ? "Free trial"
        : !demo && ready && !user
          ? "Learning & coaching"
          : mode === "course"
            ? (courseData?.course.title ?? "Programme")
            : mode === "training"
              ? "Your training"
              : mode === "admin"
                ? "Coach studio"
                : (workspacePages.find(
                    (page) => page.path === (mode && `/${mode}`),
                  )?.label ?? "Learning & coaching"));
  const pageDescription =
    (needsCoachSecurity || mode === "security"
      ? "Secure your JATHLETEB coach account with an authenticator code."
      : undefined) ??
    (isAuthMode(mode) ? authDescriptions[mode] : undefined) ??
    (mode === "assistant"
      ? "Ask JathleteB about Josh’s calisthenics programmes, equipment, free trial and online coaching."
      : mode === "trial"
        ? "Try a free sample week of Josh’s 12-week calisthenics programmes."
        : mode === "course"
          ? `Follow ${courseData?.course.title ?? "your programme"} in your JATHLETEB learning workspace.`
          : mode === "training"
            ? "Share your training details with Josh so he can prepare your programme or customised plan."
            : mode === "admin"
              ? "Manage JATHLETEB programmes, customers and plan reviews in the coach studio."
              : "Follow your calisthenics programme, log workouts and check in with Josh in the JATHLETEB learning workspace.");
  useEffect(() => {
    document.title = `${pageTitle}${demo ? " (sample)" : ""} | JATHLETEB`;
    for (const selector of [
      'meta[name="description"]',
      'meta[property="og:description"]',
    ])
      document
        .querySelector<HTMLMetaElement>(selector)
        ?.setAttribute("content", pageDescription);
  }, [pageTitle, pageDescription, demo]);
  const navigate = (url: string) => {
    history.pushState({}, "", url);
    // Clear in the same render so a newly mounted form never shows a stale error.
    setError("");
    setPath(location.pathname.replace(/\/$/, ""));
    setQuery(location.search);
  };
  useEffect(() => {
    let active = true;
    const revision = authRevision.current;
    const pop = () => {
      setError("");
      setPath(location.pathname.replace(/\/$/, ""));
      setQuery(location.search);
    };
    const click = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
      if (
        !a ||
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey ||
        a.target ||
        a.hasAttribute("download")
      )
        return;
      const url = new URL(a.href);
      // Let the browser perform same-page anchor scrolling and keyboard focus.
      if (
        url.pathname === location.pathname &&
        url.search === location.search &&
        url.hash
      )
        return;
      if (url.origin === location.origin && url.pathname.startsWith("/learn")) {
        e.preventDefault();
        navigate(url.pathname + url.search + url.hash);
      }
    };
    window.addEventListener("popstate", pop);
    document.addEventListener("click", click);
    void api<{ user: User | null; csrf: string | null }>("/session")
      .then((s) => {
        if (active && revision === authRevision.current) {
          setUser(s.user);
          setCsrf(s.csrf);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
      window.removeEventListener("popstate", pop);
      document.removeEventListener("click", click);
    };
  }, []);
  // Tabs share one session cookie. Signing out in another tab must clear this
  // tab's private data, not leave it behind a "Please sign in" error.
  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel("jathleteb-session");
      sessionChannel.current = channel;
      channel.addEventListener("message", sessionEnded);
    } catch {
      /* Storage events still carry the notice. */
    }
    const storage = (event: StorageEvent) => {
      if (event.key === "jathleteb:session-ended") sessionEnded();
    };
    window.addEventListener("storage", storage);
    return () => {
      channel?.removeEventListener("message", sessionEnded);
      channel?.close();
      sessionChannel.current = null;
      window.removeEventListener("storage", storage);
    };
  }, [sessionEnded]);
  useEffect(() => {
    if (!ready || demo) return;
    let pending = false;
    const recheck = async () => {
      if (pending || !userRef.current) return;
      pending = true;
      const revision = authRevision.current;
      try {
        const session = await api<{ user: User | null; csrf: string | null }>(
          "/session",
        );
        if (
          revision === authRevision.current &&
          !session.user &&
          userRef.current
        )
          clearSignedIn();
      } catch {
        /* The next authenticated call handles an expired session. */
      } finally {
        pending = false;
      }
    };
    const visible = () => {
      if (document.visibilityState === "visible") void recheck();
    };
    window.addEventListener("focus", recheck);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("focus", recheck);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [ready, demo, clearSignedIn]);
  useEffect(() => {
    setUnauthorizedHandler(sessionEnded);
    return () => setUnauthorizedHandler(null);
  }, [sessionEnded]);
  useEffect(() => {
    setError("");
    if (focusedPath.current !== null && focusedPath.current !== path)
      document
        .querySelector<HTMLElement>("#academy-main")
        ?.focus({ preventScroll: true });
    focusedPath.current = path;
    if (!location.hash || !document.getElementById(location.hash.slice(1)))
      window.scrollTo(0, 0);
  }, [path]);
  // The product list changes the position of coaching. Wait for the catalogue
  // once, without pulling users back on subsequent dashboard refreshes.
  const anchorReady =
    demo || (ready && (mode !== "courses" || courses !== null));
  useEffect(() => {
    if (!anchorReady || !location.hash) return;
    const target = document.getElementById(location.hash.slice(1));
    // A delayed response must not steal focus from someone already typing.
    if (
      document.activeElement !== document.body &&
      document.activeElement !== target &&
      document.activeElement?.id !== "academy-main"
    )
      return;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ behavior: "instant" });
  }, [path, query, anchorReady]);
  async function refresh(request = ++workspaceRequest.current) {
    const revision = authRevision.current;
    const catalogue = await api<{ courses: Course[] }>("/courses");
    if (
      revision !== authRevision.current ||
      request !== workspaceRequest.current
    )
      return;
    setCourses(catalogue.courses);
    if (user) {
      const dashboard = await api<Data>("/dashboard");
      if (
        revision === authRevision.current &&
        request === workspaceRequest.current
      )
        setData(dashboard);
    }
  }
  async function updateTracking(
    path: string,
    method: "POST" | "DELETE",
    body?: unknown,
  ) {
    const revision = authRevision.current;
    await api(path, method, body);
    if (revision !== authRevision.current) return;
    // The write is confirmed. A failed read must not invite a duplicate submission.
    const request = ++workspaceRequest.current;
    try {
      await refresh(request);
    } catch {
      if (
        revision === authRevision.current &&
        request === workspaceRequest.current
      )
        setError(
          "Your change was saved. Reload the page to see your latest history.",
        );
    }
  }
  useEffect(() => {
    if (!ready) return;
    if (demo || needsCoachSecurity) return;
    // Initial loads and post-save refreshes share an order, so a slower initial
    // response cannot replace the newer snapshot containing the saved record.
    const revision = authRevision.current,
      request = ++workspaceRequest.current;
    let cancelled = false;
    const current = () =>
      !cancelled &&
      revision === authRevision.current &&
      request === workspaceRequest.current;
    void api<{ courses: Course[] }>("/courses")
      .then((c) => {
        if (current()) setCourses(c.courses);
      })
      .catch(() => {
        if (current()) setCourses((previous) => previous ?? sampleCourses);
      });
    if (user)
      void api<Data>("/dashboard")
        .then((d) => {
          if (current()) setData(d);
        })
        .catch((e) => {
          if (current() && !(e instanceof ApiError && e.status === 401))
            setError(e.message);
        });
    return () => {
      cancelled = true;
    };
  }, [user, ready, demo, needsCoachSecurity]);
  useEffect(() => {
    courseRequest.current++;
    setCourseData(null);
    if (demo && courseId && !sampleCourse)
      setError("Sample programme not found.");
    if (demo || !courseId || needsCoachSecurity) return;
    let cancelled = false;
    if (user)
      void api<{
        course: Course;
        programme: Programme | null;
        exerciseVideos?: Record<string, string>;
        lessons: Lesson[];
        progressRevision: number;
      }>(`/courses/${courseId}`)
        .then((c) => {
          if (!cancelled) setCourseData(c);
        })
        .catch((e) => {
          if (!cancelled && !(e instanceof ApiError && e.status === 401))
            setError(e.message);
        });
    return () => {
      cancelled = true;
    };
  }, [courseId, user, demo, sampleCourse, needsCoachSecurity]);
  async function run(fn: () => Promise<void>, success?: string) {
    const revision = authRevision.current;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await fn();
      if (success && revision === authRevision.current) setMessage(success);
      return true;
    } catch (e) {
      if (revision === authRevision.current) setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function join(course: Course, consent = false) {
    await run(async () => {
      if (demo) {
        setDemoData((d) => ({
          ...d,
          courses: d.courses.some((c) => c.id === course.id)
            ? d.courses
            : [...d.courses, { ...course, total: 4, completed: 0 }],
        }));
        navigate(`${prefix}/course/${course.id}`);
        return;
      }
      if (!user) {
        navigate("/learn/register");
        return;
      }
      if (!course.enrolled) {
        if (course.sample) await api(`/courses/${course.id}/enrol`, "POST", {});
        else {
          const checkout = await api<{ url: string }>("/checkout", "POST", {
            courseId: course.id,
            consent,
          });
          if (new URL(checkout.url).hostname !== "checkout.stripe.com")
            throw new Error("Unexpected checkout destination.");
          location.assign(checkout.url);
          return;
        }
      }
      await refresh();
      navigate(`${prefix}/course/${course.id}`);
    });
  }
  async function complete(lesson: Lesson, completed = !lesson.completed) {
    const revision = authRevision.current,
      request = courseRequest.current;
    return run(async () => {
      if (demo) {
        const updated = completed
          ? [...new Set([...demoComplete, lesson.id])]
          : demoComplete.filter((id) => id !== lesson.id);
        setDemoComplete(updated);
        setDemoData((d) => ({
          ...d,
          courses: d.courses.map((c) => ({
            ...c,
            completed: updated.filter((id) => id.startsWith(`${c.id}-`)).length,
          })),
        }));
      } else {
        let staleProgress = false;
        try {
          await api(`/lessons/${lesson.id}/progress`, "PUT", {
            completed,
            progressRevision: courseData?.progressRevision ?? 0,
          });
        } catch (cause) {
          if (!(cause instanceof ApiError) || cause.status !== 412) throw cause;
          staleProgress = true;
        }
        if (revision !== authRevision.current) return;
        if (request === courseRequest.current) {
          const updated = await api<{
            course: Course;
            lessons: Lesson[];
            progressRevision: number;
          }>(`/courses/${courseId}`);
          if (revision !== authRevision.current) return;
          setCourseData((current) =>
            request === courseRequest.current &&
            current &&
            current.course.id === courseId &&
            updated.progressRevision >= current.progressRevision
              ? updated
              : current,
          );
        }
        await refresh();
        if (staleProgress && request === courseRequest.current)
          throw new Error(
            "Your progress was reset in another session. This programme has refreshed. You can start again when you’re ready.",
          );
      }
    });
  }
  async function resetProgress(scope: "all" | "course") {
    const resetCourse = scope === "course" ? courseId : undefined,
      revision = authRevision.current,
      request = courseRequest.current;
    const saved = await run(
      async () => {
        if (demo) {
          const resetIds = resetCourse
            ? new Set(sampleLessons(resetCourse).map((l) => l.id))
            : null;
          const updated = resetIds
            ? demoComplete.filter((id) => !resetIds.has(id))
            : [];
          setDemoComplete(updated);
          setDemoProgressRevision((v) => v + 1);
          setDemoData((d) => ({
            ...d,
            courses: d.courses.map((c) => ({
              ...c,
              completed: updated.filter((id) => id.startsWith(`${c.id}-`))
                .length,
            })),
          }));
        } else {
          await api("/progress/reset", "POST", {
            scope,
            confirm: true,
            ...(resetCourse ? { courseId: resetCourse } : {}),
          });
          if (revision !== authRevision.current) return;
          if (courseId && request === courseRequest.current) {
            const updated = await api<{
              course: Course;
              lessons: Lesson[];
              progressRevision: number;
            }>(`/courses/${courseId}`);
            if (revision !== authRevision.current) return;
            setCourseData((current) =>
              request === courseRequest.current &&
              current?.course.id === courseId &&
              updated.progressRevision >= current.progressRevision
                ? updated
                : current,
            );
          }
          await refresh();
        }
      },
      scope === "all"
        ? "All course completion marks reset."
        : "Programme completion marks reset.",
    );
    if (saved)
      requestAnimationFrame(() =>
        document.getElementById("academy-main")?.focus({ preventScroll: true }),
      );
    return saved;
  }
  const showingAuth = isAuthMode(mode);
  const feedback = (
    <>
      {/* Auth forms render their error beside the submit button instead. */}
      {error && !showingAuth && (
        <p className="academy-error" role="alert">
          {error}
        </p>
      )}
      <StatusToast message={message} onDismiss={dismissMessage} />
      {devLink && (
        <p className="academy-notice">
          Local email preview:{" "}
          <a href={new URL(devLink).pathname + new URL(devLink).search}>
            {devLink.includes("/reset") ? "Reset password" : "Verify email"}
          </a>
        </p>
      )}
    </>
  );
  if (showingAuth)
    return (
      <main
        className="academy auth-page member-entry"
        id="academy-main"
        tabIndex={-1}
      >
        {feedback}
        <Auth
          key={`${mode}:${query}`}
          mode={mode}
          busy={busy}
          error={error}
          onSubmit={async (action, body) => {
            await run(async () => {
              if (action === "verify" || action === "reset") {
                const token = new URLSearchParams(location.search).get("token");
                if (!isValidLinkToken(token))
                  throw new Error(INVALID_LINK_MESSAGE);
              }
              const result = await api<{
                user?: User;
                csrf?: string;
                message?: string;
                verificationEmail?: "sent" | "failed";
                devLink?: string;
              }>(`/auth/${action}`, "POST", body);
              if (result.user) {
                authRevision.current++;
                setCoachRecoveryCodes([]);
                setUser(result.user);
                setCsrf(result.csrf ?? null);
                setReady(true);
              }
              if (action === "login") {
                setVerificationEmail(null);
                navigate(handoffQuestion ? "/learn/assistant" : "/learn");
              } else if (action === "register") {
                navigate(handoffQuestion ? "/learn/assistant" : "/learn");
                setDevLink(result.devLink);
                setVerificationEmail(result.verificationEmail ?? null);
                setMessage(result.message ?? "Account created.");
              } else {
                if (action === "verify" || action === "reset")
                  setVerificationEmail(null);
                setMessage(result.message ?? "Saved.");
                setDevLink(result.devLink);
                if (action === "verify") {
                  const session = await api<{ user: User; csrf: string }>(
                    "/session",
                  );
                  authRevision.current++;
                  setUser(session.user);
                  setCsrf(session.csrf);
                }
                if (action === "reset") {
                  authRevision.current++;
                  setCoachRecoveryCodes([]);
                  setUser(null);
                  setCsrf(null);
                  setData(emptyDashboard);
                  setCourseData(null);
                  setCourses(null);
                  navigate("/learn/login");
                }
              }
            });
          }}
        />
      </main>
    );
  async function signOut() {
    await api("/auth/logout", "POST", {});
    clearSignedIn();
    notifySessionEnded();
    navigate("/learn/login");
  }
  if (
    !demo &&
    user?.role === "coach" &&
    (needsCoachSecurity || coachRecoveryCodes.length > 0 || mode === "security")
  ) {
    const revision = authRevision.current;
    return (
      <ChunkBoundary standalone>
        <Suspense fallback={<LearningBoot />}>
          <CoachSecurity
            key={user.id}
            user={user}
            recoveryCodes={coachRecoveryCodes}
            devLink={devLink}
            onSession={(result: MfaSession) => {
              if (revision !== authRevision.current) return;
              authRevision.current++;
              setUser(result.user);
              if (result.csrf) setCsrf(result.csrf);
              setCoachRecoveryCodes(result.recoveryCodes ?? []);
              setError("");
              setMessage("");
              setData(emptyDashboard);
              setCourseData(null);
              navigate(
                result.recoveryCodes ? "/learn/security" : "/learn/admin",
              );
            }}
            onCodesSaved={() => {
              setCoachRecoveryCodes([]);
              navigate("/learn/admin");
            }}
            onExit={() => void run(signOut)}
            onResend={async () => {
              const result = await api<{ devLink?: string }>(
                "/auth/resend",
                "POST",
                {},
              );
              if (revision === authRevision.current) setDevLink(result.devLink);
            }}
          />
        </Suspense>
      </ChunkBoundary>
    );
  }
  const logged = demo ? sampleUser : user;
  return (
    <Shell path={path} user={user} demo={demo} onExit={() => void run(signOut)}>
      {feedback}
      {/* Sample data is local: a slow session lookup must not block the demo.
          Keep the lookup running so leaving the demo still restores sign-in. */}
      {mode === "assistant" ? (
        <SiteAssistant
          key={demo ? "demo" : authRevision.current}
          resumeQuestion={demo ? null : handoffQuestion}
          onSignIn={(question) => {
            setHandoffQuestion(question);
            navigate("/learn/login");
          }}
          user={user}
          demo={demo}
        />
      ) : mode === "trial" ? (
        <Trial
          prefix={prefix}
          query={query}
          onNavigate={(search) => {
            history.replaceState({}, "", `${prefix}/trial${search}`);
            setQuery(location.search);
          }}
        />
      ) : !ready && !demo && mode !== "courses" ? (
        <WorkspaceSkeleton />
      ) : !logged ? (
        <>
          {mode !== "courses" && (
            <div className="training-welcome">
              <h1>
                YOUR TRAINING. <span>YOUR SPACE.</span>
              </h1>
              <p>
                {mode
                  ? "Sign in to open this part of your workspace."
                  : "Follow your programme, log workouts and check in with Josh."}
              </p>
              <div className="academy-actions">
                <a className="academy-button" href="/learn/login">
                  Sign in
                </a>
                <a className="academy-secondary" href="/learn/register">
                  Create an account
                </a>
              </div>
              <a className="sample-link" href="/learn/demo">
                Explore sample workspace
              </a>
            </div>
          )}
          <Courses
            key={query}
            embedded={mode !== "courses"}
            user={null}
            demo={false}
            courses={courses}
            onJoin={join}
            busy={busy}
          />
        </>
      ) : mode === "" ? (
        <Dashboard data={workspace} prefix={prefix} />
      ) : mode === "training" ? (
        <TrainingIntake key={logged.id} demo={demo} />
      ) : mode === "courses" ? (
        <Courses
          key={query}
          user={logged}
          demo={demo}
          prefix={prefix}
          courses={
            demo
              ? sampleCourses.map((c) => ({
                  ...c,
                  enrolled: demoData.courses.some((d) => d.id === c.id),
                }))
              : courses
          }
          onJoin={join}
          busy={busy}
        />
      ) : mode === "course" ? (
        courseData?.programme &&
        new URLSearchParams(query).get("view") !== "lessons" &&
        !new URLSearchParams(query).has("lesson") ? (
          <ProgrammeView
            course={courseData.course}
            programme={courseData.programme}
            videos={courseData.exerciseVideos}
            lessons={courseData.lessons}
            prefix={prefix}
            selection={programmeSelection(
              courseData.programme,
              new URLSearchParams(query),
            )}
            onSelect={({ week, day, exercise }) => {
              const params = new URLSearchParams({ week: String(week) });
              if (day) params.set("day", day);
              if (exercise) params.set("exercise", exercise);
              history.replaceState(
                {},
                "",
                `${prefix}/course/${courseId}?${params}`,
              );
              setQuery(location.search);
            }}
            extra={!demo && <SupportForm topic="wrong-level" compact />}
          />
        ) : courseData ? (
          <CoursePlayer
            key={`${courseData.course.id}:${courseData.progressRevision}`}
            {...courseData}
            prefix={prefix}
            selected={new URLSearchParams(query).get("lesson") ?? ""}
            onSelect={(id) => {
              const next = `${prefix}/course/${courseId}?${courseData.programme ? "view=lessons&" : ""}lesson=${id}`;
              history.replaceState({}, "", next);
              setQuery(location.search);
            }}
            onComplete={complete}
            onReset={() => resetProgress("course")}
            busy={busy}
          />
        ) : !error ? (
          <BrandLoader label="Loading your lessons…" />
        ) : (
          <a href={`${prefix}/courses`} className="academy-button">
            Back to programmes
          </a>
        )
      ) : mode === "workouts" ? (
        <Workouts
          workouts={workspace.workouts}
          busy={busy}
          onSave={(b) =>
            run(async () => {
              if (demo)
                setDemoData((d) => ({
                  ...d,
                  workouts: newestFirst([
                    { ...(b as Workout), id: crypto.randomUUID() },
                    ...d.workouts,
                  ]),
                }));
              else await updateTracking("/workouts", "POST", b);
            }, "Workout saved.")
          }
          onDelete={(id) =>
            void run(async () => {
              if (demo)
                setDemoData((d) => ({
                  ...d,
                  workouts: d.workouts.filter((w) => w.id !== id),
                }));
              else await updateTracking(`/workouts/${id}`, "DELETE");
            }, "Workout deleted.")
          }
        />
      ) : mode === "progress" ? (
        <>
          <Progress
            skills={workspace.skills}
            workouts={workspace.workouts}
            completed={workspace.courses.reduce(
              (n, c) => n + (c.completed ?? 0),
              0,
            )}
            total={workspace.courses.reduce((n, c) => n + (c.total ?? 0), 0)}
            busy={busy}
            onSave={(b) =>
              run(async () => {
                if (demo)
                  setDemoData((d) => ({
                    ...d,
                    skills: newestFirst([
                      { ...(b as Skill), id: crypto.randomUUID() },
                      ...d.skills,
                    ]),
                  }));
                else await updateTracking("/skills", "POST", b);
              }, "Skill record saved.")
            }
            onDelete={(id) =>
              void run(async () => {
                if (demo)
                  setDemoData((d) => ({
                    ...d,
                    skills: d.skills.filter((s) => s.id !== id),
                  }));
                else await updateTracking(`/skills/${id}`, "DELETE");
              }, "Skill record deleted.")
            }
          />
          <ResetProgress all busy={busy} onReset={() => resetProgress("all")} />
        </>
      ) : mode === "checkins" ? (
        <Checkins
          key={demo ? "demo" : "live"}
          checkins={workspace.checkins}
          busy={busy}
          demo={demo}
          onSend={(b) =>
            run(
              async () => {
                if (demo)
                  setDemoData((d) => ({
                    ...d,
                    checkins: [
                      {
                        ...(b as Checkin),
                        id: crypto.randomUUID(),
                        feedback: "",
                      },
                      ...d.checkins,
                    ],
                  }));
                else await updateTracking("/checkins", "POST", b);
              },
              demo
                ? "Sample check-in saved. It was not sent to Josh."
                : "Check-in sent.",
            )
          }
        />
      ) : mode === "account" ? (
        <>
          <Account
            user={logged}
            orders={workspace.orders}
            demo={demo}
            busy={busy}
            verificationEmail={verificationEmail}
            onRefresh={refresh}
            onDelete={async (password) => {
              await api("/account", "DELETE", {
                password,
                confirmation: "DELETE",
              });
              setCsrf(null);
              // Full navigation discards private state. Avoid re-rendering the
              // signed-out workspace and starting new requests during unload.
              location.replace("/learn/login?account=deleted");
            }}
            onResend={() =>
              void run(async () => {
                const response = await api<{
                  message: string;
                  devLink?: string;
                }>("/auth/resend", "POST", {});
                setMessage(response.message);
                setVerificationEmail("sent");
                setDevLink(response.devLink);
              })
            }
            onSave={(name) =>
              void run(async () => {
                const revision = authRevision.current;
                const result = await api<{ user: User }>("/profile", "PATCH", {
                  name,
                });
                if (revision === authRevision.current) setUser(result.user);
              }, "Profile updated.")
            }
          />
          <SupportForm demo={demo} />
        </>
      ) : mode === "admin" ? (
        user?.role === "coach" ? (
          <ChunkBoundary>
            <Suspense fallback={<BrandLoader label="Loading coach studio…" />}>
              <Admin />
            </Suspense>
          </ChunkBoundary>
        ) : (
          <div className="academy-empty">
            <h1>COACH ACCESS REQUIRED.</h1>
            <p>This workspace is only available to Josh’s coach account.</p>
          </div>
        )
      ) : (
        <div className="academy-empty">
          <h1>BACK TO THE BASICS.</h1>
          <a href={prefix}>Return to dashboard</a>
        </div>
      )}
    </Shell>
  );
}
