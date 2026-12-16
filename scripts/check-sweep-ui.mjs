import assert from "node:assert/strict";
import { chromium, webkit, expect } from "@playwright/test";
import {
  assertChromeVersion,
  assertSandboxArguments,
  browserEnvironment,
  fixtureOrigin,
} from "./browser-policy.mjs";

const origin = fixtureOrigin(
  process.env.BROWSER_TEST_ORIGIN ?? "http://127.0.0.1:5173",
);
const empty = {
  courses: [],
  workouts: [],
  skills: [],
  checkins: [],
  orders: [],
};
const course = (id, title) => ({
  id,
  title,
  level: "beginner",
  description: "Private fixture programme notes.",
  image: "/images/training-bars.webp",
  sample: false,
  coaching: false,
  published: true,
  price_id: "price_fixture",
});
const lesson = (id, courseId, position, title) => ({
  id,
  course_id: courseId,
  position,
  title,
  body: "Private fixture lesson notes.",
  video_id: null,
  resource_id: null,
  completed: false,
});
function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function fixturePage(browser, role, handler) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    serviceWorkers: "block",
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.context().route("**/*", async (route) => {
    if (new URL(route.request().url()).origin !== origin)
      return route.abort("blockedbyclient");
    const response = await route.fetch({ maxRedirects: 0 });
    if (response.status() >= 300 && response.status() < 400)
      return route.abort("blockedbyclient");
    return route.fulfill({ response });
  });
  await page.context().routeWebSocket(/.*/, (route) => route.close());
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort("blockedbyclient");
    try {
      let data = await handler(url.pathname, route.request());
      if (data === undefined) {
        if (url.pathname === "/api/session")
          data = {
            user: {
              id: "sweep-fixture",
              name: "Sweep QA",
              email: "qa@example.invalid",
              role,
              verified: true,
            },
            csrf: "fixture-csrf",
          };
        else if (url.pathname === "/api/courses") data = { courses: [] };
        else if (url.pathname === "/api/dashboard") data = empty;
        else if (url.pathname === "/api/coaching")
          data = { checkout: "not-connected", orders: [] };
        else throw new Error(`Unexpected fixture request: ${url.pathname}`);
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    } catch (error) {
      errors.push(error.message);
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: error.message }),
      });
    }
  });
  return { page, errors };
}
async function flushResponse(page, path, release) {
  const response = page.waitForResponse(
    (r) => new URL(r.url()).pathname === path,
  );
  release();
  await (await response).finished();
  // Let the application consume the released response before checking state.
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
}
async function checkProgrammeLinks(browser, label) {
  const gate = deferred();
  const courses = [
    {
      ...course("routine-beginner", "Beginner weekly programme"),
      product: "routine",
    },
    {
      ...course("customised-plan", "Customised 7-day plan"),
      product: "customised",
      level: "any",
    },
  ];
  const { page, errors } = await fixturePage(
    browser,
    "student",
    async (path, request) => {
      if (path === "/api/courses") {
        // The home page reads the catalogue to decide what is on sale; only the
        // catalogue page itself is held back to check delayed anchor focus.
        const framePath = new URL(request.frame().url()).pathname;
        if (framePath.startsWith("/learn")) await gate.promise;
        return { courses };
      }
    },
  );
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(origin);
    await page.getByRole("button", { name: /Find your level/i }).click();
    const reps = page.getByRole("spinbutton", { name: "Pull-ups" });
    await reps.fill("");
    await expect(reps).toHaveValue("");
    await page.getByRole("button", { name: /Find my starting point/i }).click();
    await expect(reps).toBeFocused();
    await reps.fill("0");
    await page.getByRole("button", { name: /Find my starting point/i }).click();
    await page
      .getByRole("button", { name: /See beginner programmes/i })
      .click();
    await expect(page.getByRole("tab", { name: /beginner/i })).toBeFocused();
    const pdfLink = page.getByRole("link", {
      name: "Buy the PDF",
      exact: true,
    });
    const customLink = page.getByRole("link", {
      name: "Buy a customised plan",
      exact: true,
    });
    await expect(pdfLink).toHaveAttribute(
      "href",
      "/learn/courses?level=beginner#routine-beginner",
    );
    await expect(customLink).toHaveAttribute(
      "href",
      "/learn/courses#customised-plan",
    );
    const pdf = await pdfLink.getAttribute("href");
    const custom = await customLink.getAttribute("href");
    assert.equal(pdf, "/learn/courses?level=beginner#routine-beginner");
    assert.equal(custom, "/learn/courses#customised-plan");
    await page
      .getByRole("link", { name: "Choose a coaching plan", exact: true })
      .click();
    const coaching = page.getByRole("heading", {
      name: /choose your coaching plan/i,
    });
    await expect(coaching).toBeVisible();
    gate.resolve();
    await expect(page.locator(".course-catalogue article")).toHaveCount(2);
    await expect(coaching).toBeFocused();
    await expect(coaching).toBeInViewport({ ratio: 1 });
    await page.goto(new URL(pdf, origin).href);
    await expect(
      page.getByRole("heading", { name: courses[0].title }),
    ).toBeFocused();
    await expect(
      page.locator('.workspace-filters [aria-pressed="true"] small'),
    ).toHaveText("2");
    await page.goto(new URL(custom, origin).href);
    await expect(
      page.getByRole("heading", { name: courses[1].title }),
    ).toBeFocused();
    await page.goto(origin + "/learn/assistant");
    await page
      .getByLabel("What would you like to know?")
      .fill("What does coaching cost?");
    await page.getByRole("button", { name: "Find an answer" }).click();
    await expect(page.locator(".assistant-answer h2")).toBeFocused();
    await expect(page.locator(".assistant-answer a")).toHaveAttribute(
      "href",
      "/learn/courses#coaching-plans-title",
    );
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${label}: quiz validation, delayed checkout links, filter counts and answer focus`,
    );
  } finally {
    gate.resolve();
    await page.close();
  }
}
async function checkStudio(browser, label) {
  const a = course("course-a", "Programme A"),
    b = course("course-b", "Programme B");
  const attached = {
    ...lesson("lesson-b-0", b.id, 0, "B attached lesson"),
    video_id: "11111111-1111-4111-8111-111111111111",
    resource_id: "22222222-2222-4222-8222-222222222222",
  };
  const bLessons = [attached, lesson("lesson-b-2", b.id, 2, "B later lesson")];
  let gate = deferred(),
    started = deferred(),
    saved;
  const { page, errors } = await fixturePage(
    browser,
    "coach",
    async (path, request) => {
      if (path === "/api/admin")
        return {
          courses: [a, b],
          students: [],
          checkins: [],
          orders: [],
          media: [],
          limits: { mediaMaxMb: 50 },
        };
      if (path === "/api/courses/course-a") {
        started.resolve();
        await gate.promise;
        return {
          course: a,
          lessons: [lesson("lesson-a", a.id, 0, "A delayed lesson")],
          progressRevision: 0,
        };
      }
      if (path === "/api/courses/course-b")
        return { course: b, lessons: bLessons, progressRevision: 0 };
      if (
        path === "/api/admin/lessons/lesson-b-0" &&
        request.method() === "PUT"
      ) {
        saved = request.postDataJSON();
        return { ok: true };
      }
    },
  );
  try {
    await page.goto(`${origin}/learn/admin`);
    const editA = page.getByRole("button", {
      name: /Programme A.*Edit programme/,
    });
    const editB = page.getByRole("button", {
      name: /Programme B.*Edit programme/,
    });
    await editA.click();
    await started.promise;
    await expect(
      page.getByText("Loading lessons…", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "+ Add lesson", exact: true }),
    ).toHaveCount(0);
    await editB.click();
    await expect(
      page.getByRole("button", { name: /B attached lesson/ }),
    ).toBeVisible();
    await flushResponse(page, "/api/courses/course-a", gate.resolve);
    await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
      "Programme B",
    );
    await expect(
      page.getByRole("button", { name: /B attached lesson/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /A delayed lesson/ }),
    ).toHaveCount(0);
    console.log(
      `PASS ${label}: out-of-order studio loads preserve the selected programme`,
    );

    gate = deferred();
    started = deferred();
    await editA.click();
    await started.promise;
    await page
      .getByRole("button", { name: "+ New programme", exact: true })
      .click();
    await flushResponse(page, "/api/courses/course-a", gate.resolve);
    await expect(
      page.getByRole("heading", { name: "NEW PROGRAMME", exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel("Title", { exact: true })).toHaveValue("");
    await expect(
      page.getByRole("button", { name: /A delayed lesson/ }),
    ).toHaveCount(0);
    console.log(
      `PASS ${label}: New programme invalidates pending lesson loads`,
    );

    await editB.click();
    await page.getByRole("button", { name: /B attached lesson/ }).click();
    await expect(page.locator('select[name="video_id"]')).toHaveValue(
      attached.video_id,
    );
    await expect(page.locator('select[name="resource_id"]')).toHaveValue(
      attached.resource_id,
    );
    await page
      .getByRole("button", { name: "Save lesson", exact: true })
      .click();
    await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
    assert.equal(saved.video_id, attached.video_id);
    assert.equal(saved.resource_id, attached.resource_id);
    await page
      .getByRole("button", { name: "+ Add lesson", exact: true })
      .click();
    await expect(
      page.getByLabel("Order (starts at 0)", { exact: true }),
    ).toHaveValue("3");
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${label}: lesson saves retain older attachments and new lessons avoid occupied positions`,
    );
  } finally {
    gate.resolve();
    await page.close();
  }
}
async function checkLearner(browser, label) {
  const paid = course("paid-course", "Paid notes programme");
  const previous = {
    id: "past-workout",
    title: "Previous pull session",
    day: "2026-11-10",
    notes: "Keep the same form.\nRest between sets.",
    exercises: [
      { name: "Pull-ups", sets: 4, reps: 6 },
      { name: "Rows", sets: 3, reps: 10 },
    ],
  };
  const future = {
    ...previous,
    id: "future-workout",
    title: "Future session",
    day: "2026-11-15",
  };
  let workouts = [future, previous],
    posts = [];
  const { page, errors } = await fixturePage(
    browser,
    "student",
    async (path, request) => {
      if (path === "/api/dashboard") return { ...empty, workouts };
      if (path === "/api/workouts" && request.method() === "POST") {
        const body = request.postDataJSON();
        posts.push(body);
        workouts = [{ ...body, id: "saved-workout" }, ...workouts];
        return { id: "saved-workout" };
      }
      if (path === "/api/courses/paid-course")
        return {
          course: paid,
          lessons: [lesson("notes-lesson", paid.id, 0, "Read your notes")],
          progressRevision: 0,
        };
    },
  );
  try {
    await page.clock.setFixedTime(new Date("2026-11-14T12:00:00Z"));
    await page.goto(`${origin}/learn`);
    await expect(page.locator(".weekly-workouts p")).toHaveText(
      "1 workout completed",
    );
    await page
      .getByRole("link", { name: "Log a workout", exact: true })
      .click();
    const repeat = page.getByRole("button", {
      name: "Repeat Previous pull session",
      exact: true,
    });
    const addExercise = page.getByRole("button", { name: "+ Add exercise" });
    await addExercise.click();
    for (const replace of [false, true]) {
      const [prompt] = await Promise.all([
        page.waitForEvent("dialog", { timeout: 5000 }).then(async (dialog) => {
          const message = dialog.message();
          if (replace) await dialog.accept();
          else await dialog.dismiss();
          return message;
        }),
        repeat.click(),
      ]);
      assert.match(prompt, /replace your unsaved workout/i);
      if (!replace)
        await expect(
          page.getByLabel("Exercise 2", { exact: true }),
        ).toHaveValue("");
    }
    await expect(page.getByLabel("Session name", { exact: true })).toHaveValue(
      previous.title,
    );
    await expect(
      page.getByLabel("Session name", { exact: true }),
    ).toBeFocused();
    await expect(page.getByLabel("Date", { exact: true })).toHaveValue(
      "2026-11-14",
    );
    await expect(page.getByLabel("Session notes", { exact: true })).toHaveValue(
      previous.notes,
    );
    for (const [index, exercise] of previous.exercises.entries()) {
      await expect(
        page.getByLabel(`Exercise ${index + 1}`, { exact: true }),
      ).toHaveValue(exercise.name);
      await expect(
        page.getByLabel("Sets", { exact: true }).nth(index),
      ).toHaveValue(String(exercise.sets));
      await expect(
        page.getByLabel("Reps", { exact: true }).nth(index),
      ).toHaveValue(String(exercise.reps));
    }
    assert.equal(posts.length, 0, "Repeat only prepares a draft");
    await page
      .getByRole("button", { name: "Save workout", exact: true })
      .click();
    await expect(page.getByRole("status")).toContainText("Workout saved.");
    assert.deepEqual(posts, [
      {
        title: previous.title,
        day: "2026-11-14",
        notes: previous.notes,
        exercises: previous.exercises,
      },
    ]);
    await expect(
      page.getByRole("heading", { name: previous.title, exact: true }),
    ).toHaveCount(2);
    await expect(
      page
        .locator(".academy-history article")
        .filter({ hasText: "10 Nov 2026" }),
    ).toHaveCount(1);
    await expect(
      page.getByRole("heading", { name: future.title, exact: true }),
    ).toBeVisible();
    // A completed save leaves a fresh form. Repeat should work immediately.
    await repeat.first().click();
    await expect(page.getByLabel("Session name", { exact: true })).toHaveValue(
      previous.title,
    );
    await page
      .getByRole("navigation", { name: "Learning navigation" })
      .getByRole("link", { name: "Dashboard", exact: true })
      .click();
    await expect(page.locator(".weekly-workouts p")).toHaveText(
      "2 workouts completed",
    );
    console.log(
      `PASS ${label}: future workouts do not count; Repeat prepares today's editable workout and saves once`,
    );
    await page.goto(`${origin}/learn/course/paid-course`);
    await expect(
      page.getByRole("heading", {
        name: "Follow your lesson notes",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "This lesson has no video. Read the notes below to begin.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(page.getByText(/sample programme|sample lesson/i)).toHaveCount(
      0,
    );
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${label}: paid lessons without video use neutral lesson copy`,
    );
  } finally {
    await page.close();
  }
}
async function checkDashboardRace(browser, label) {
  const gate = deferred(),
    started = deferred();
  let reads = 0,
    workout;
  const saveStarted = deferred(),
    saveGate = deferred();
  const { page, errors } = await fixturePage(
    browser,
    "student",
    async (path, request) => {
      if (path === "/api/dashboard") {
        if (++reads === 1) {
          started.resolve();
          await gate.promise;
          return empty;
        }
        return { ...empty, workouts: workout ? [workout] : [] };
      }
      if (path === "/api/workouts" && request.method() === "POST") {
        workout = { ...request.postDataJSON(), id: "race-workout" };
        saveStarted.resolve();
        await saveGate.promise;
        return { id: workout.id };
      }
    },
  );
  try {
    await page.goto(`${origin}/learn/workouts`);
    await started.promise;
    await page
      .getByLabel("Session name", { exact: true })
      .fill("Newer saved session");
    await page.getByLabel("Exercise 1", { exact: true }).fill("Squats");
    await page
      .getByRole("button", { name: "Save workout", exact: true })
      .click();
    await saveStarted.promise;
    await page.getByLabel("Session name", { exact: true }).fill("Next session");
    saveGate.resolve();
    await expect(
      page.getByRole("heading", { name: "Newer saved session", exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel("Session name", { exact: true })).toHaveValue(
      "Next session",
    );
    await flushResponse(page, "/api/dashboard", gate.resolve);
    await expect(
      page.getByRole("heading", { name: "Newer saved session", exact: true }),
    ).toBeVisible();
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${label}: delayed initial dashboard cannot overwrite the newer post-save snapshot`,
    );
  } finally {
    gate.resolve();
    saveGate.resolve();
    await page.close();
  }
}
async function checkTrackingDrafts(browser, label) {
  for (const skill of [true, false]) {
    const path = skill ? "/api/skills" : "/api/checkins";
    const gate = deferred();
    const { page, errors } = await fixturePage(
      browser,
      "student",
      async (url, request) => {
        if (url === "/api/coaching") return { orders: [{ status: "paid" }] };
        if (url === path && request.method() === "POST") {
          await gate.promise;
          return { id: "saved-record" };
        }
      },
    );
    try {
      await page.goto(origin + (skill ? "/learn/progress" : "/learn/checkins"));
      const field = page.getByLabel(
        skill ? "Skill" : "How it felt (optional)",
        {
          exact: true,
        },
      );
      await field.fill("First training update");
      if (skill) await page.getByLabel("Result", { exact: true }).fill("10");
      const submitted = page.waitForRequest(
        (r) => r.method() === "POST" && new URL(r.url()).pathname === path,
      );
      await page
        .getByRole("button", {
          name: skill ? "Save skill record" : "Send check-in",
        })
        .click();
      await submitted;
      await field.fill("Next training update");
      gate.resolve();
      await expect(page.getByRole("status")).toContainText(
        skill ? "Skill record saved." : "Check-in sent.",
      );
      await expect(field).toHaveValue("Next training update");
      assert.deepEqual(errors, []);
    } finally {
      gate.resolve();
      await page.close();
    }
  }
  console.log(
    `PASS ${label}: pending skill and check-in saves preserve newer drafts`,
  );
}
async function checkWorkoutSaveFailure(browser, label) {
  let acceptWrite = false;
  let saves = 0;
  const { page, errors } = await fixturePage(
    browser,
    "student",
    async () => undefined,
  );
  try {
    await page.goto(origin + "/learn/workouts");
    const name = page.getByLabel("Session name", { exact: true });
    await name.fill("Evening session");
    await page.getByLabel("Exercise 1", { exact: true }).fill("Rows");
    const reply = (route, status, data) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    await page.route(origin + "/api/workouts", (route) => {
      if (!acceptWrite)
        return reply(route, 400, { error: "Workout rejected." });
      saves++;
      return reply(route, 200, { id: "evening-session" });
    });
    await page.getByRole("button", { name: "Save workout" }).click();
    await expect(page.getByRole("alert")).toContainText("Workout rejected.");
    await expect(name).toHaveValue("Evening session");
    acceptWrite = true;
    await page.route(origin + "/api/dashboard", (route) =>
      reply(route, 503, { error: "Dashboard unavailable." }),
    );
    await page.getByRole("button", { name: "Save workout" }).click();
    await expect(page.getByRole("status")).toContainText("Workout saved.");
    await expect(page.getByRole("alert")).toContainText("Reload");
    await expect(name).toHaveValue("");
    assert.equal(saves, 1);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
  console.log(
    `PASS ${label}: a rejected workout keeps the draft and a confirmed save survives a dashboard outage`,
  );
}
async function checkMobileRouteScroll(browser, label) {
  // On phones the bottom navigation keeps focused fields clear of itself, but
  // the programmatic focus of the main region on each route change must never
  // move the page away from the top.
  const { page, errors } = await fixturePage(
    browser,
    "student",
    async (path) => {
      if (path === "/api/dashboard") return empty;
    },
  );
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + "/learn");
    for (const suffix of ["/courses", "/workouts", "/progress", ""]) {
      await page
        .locator(`.workspace-mobile-nav a[href="/learn${suffix}"]`)
        .click();
      await expect(page).toHaveURL(origin + "/learn" + suffix);
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      const top = await page.evaluate(() => scrollY);
      assert.equal(top, 0, `/learn${suffix} opened scrolled to ${top}px`);
    }
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${label}: phone route changes open at the top of the page`,
    );
  } finally {
    await page.close();
  }
}
async function checkHistoryLimit(browser, label) {
  let workouts = Array.from({ length: 26 }, (_, i) => ({
    id: `history-${i + 1}`,
    title: `History session ${i + 1}`,
    day: new Date(Date.UTC(2026, 0, 31) - i * 86400000)
      .toISOString()
      .slice(0, 10),
    notes: "",
    exercises: [{ name: "Rows", sets: 3, reps: 8 }],
  }));
  const { page, errors } = await fixturePage(
    browser,
    "student",
    async (path, request) => {
      if (path === "/api/dashboard") return { ...empty, workouts };
      if (path.startsWith("/api/workouts/") && request.method() === "DELETE") {
        workouts = workouts.filter((w) => w.id !== path.split("/").pop());
        return { ok: true };
      }
    },
  );
  try {
    await page.goto(origin + "/learn/workouts");
    const sessions = page.locator(".academy-history article");
    const more = page.getByRole("button", { name: /Show older sessions/ });
    await expect(sessions).toHaveCount(10);
    await expect(more).toHaveText("Show older sessions (16 more)");
    await more.click();
    await expect(sessions).toHaveCount(26);
    await expect(more).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "History session 11", exact: true }),
    ).toBeFocused();
    const remove = page.getByRole("button", {
      name: "Delete History session 20",
      exact: true,
    });
    await remove.click();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(remove).toBeFocused();
    await remove.click();
    await page
      .getByRole("button", { name: "Confirm delete", exact: true })
      .click();
    await expect(page.getByRole("status")).toContainText("Workout deleted.");
    await expect(sessions).toHaveCount(25);
    await page
      .getByRole("button", { name: "Repeat History session 26", exact: true })
      .click();
    await expect(
      page.getByLabel("Session name", { exact: true }),
    ).toBeFocused();
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
  console.log(
    `PASS ${label}: workout history shows 10 sessions, reveals older ones with focus, and keeps delete and repeat working`,
  );
}
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({
    ...(engine === chromium
      ? {
          channel: "chrome",
          args: ["--enable-automation"],
          chromiumSandbox: true,
        }
      : {}),
    headless: true,
    env: browserEnvironment(),
  });
  try {
    if (engine === chromium) {
      assertChromeVersion(browser.version());
      const session = await browser.newBrowserCDPSession();
      try {
        const { arguments: args } = await session.send(
          "Browser.getBrowserCommandLine",
        );
        assertSandboxArguments(args);
      } finally {
        await session.detach();
      }
    }
    const label = `${engine === chromium ? "installed Chrome" : "WebKit"} ${browser.version()}`;
    console.log(`Browser QA: ${label}`);
    await checkProgrammeLinks(browser, label);
    await checkWorkoutSaveFailure(browser, label);
    await checkStudio(browser, label);
    await checkLearner(browser, label);
    await checkDashboardRace(browser, label);
    await checkTrackingDrafts(browser, label);
    await checkHistoryLimit(browser, label);
    await checkMobileRouteScroll(browser, label);
  } finally {
    await browser.close();
  }
}
