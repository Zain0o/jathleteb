import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import {
  browserEnvironment,
  assertChromeVersion,
  assertSandboxArguments,
  fixtureOrigin,
} from "./browser-policy.mjs";
const origin = fixtureOrigin(
  process.env.BROWSER_TEST_ORIGIN ?? "http://127.0.0.1:5191",
);
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-automation"],
  chromiumSandbox: true,
  headless: true,
  env: browserEnvironment(),
});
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
try {
  for (const width of [393, 1280]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      serviceWorkers: "block",
    });
    let coach = false,
      submitted;
    const row = {
      intake_id: "intake-fixture",
      id: "draft-fixture",
      name: "Test customer",
      email: "fixture@example.test",
      answers: {
        goal: "endurance",
        experience: "One year",
        days: 3,
        pullups: 12,
        dips: 20,
        pushups: 25,
        muscleups: 2,
        weighted: false,
        injury: true,
        injuryNote: "Sore elbow",
        needsDiscussion: false,
        age: "18+",
        aiConsent: false,
        offer: "coaching",
      },
      placement: {
        level: "intermediate",
        reason: "Most rep ranges decide your level.",
        flag: "injury",
      },
      source_text: "Monday dips: 5 × 15–20\nWeekly source programme",
      body: "Draft for Josh to review.",
      message: "",
      revision: 1,
      late_notice_at: null,
      delivered_version: null,
      delivered_body: null,
      delivered_at: null,
      approved_revision: null,
      sent_at: null,
      email_sent_at: null,
    };
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      let response = {};
      if (url.pathname === "/api/session")
        response = {
          csrf: "fixture",
          user: {
            id: coach ? "coach" : "student",
            name: "Fixture",
            email: "fixture@example.test",
            verified: true,
            role: coach ? "coach" : "student",
          },
        };
      if (url.pathname === "/api/courses") response = { courses: [] };
      if (url.pathname === "/api/dashboard")
        response = {
          courses: [],
          workouts: [],
          skills: [],
          checkins: [],
          orders: [],
        };
      if (url.pathname === "/api/training-intakes") {
        if (route.request().method() === "POST") {
          submitted = route.request().postDataJSON();
          response = { id: "new-intake", placement: row.placement };
        } else response = { intakes: [] };
      }
      if (url.pathname === "/api/admin")
        response = {
          courses: [],
          students: [],
          checkins: [],
          orders: [],
          media: [],
        };
      if (url.pathname === "/api/admin/plan-reviews")
        response = { aiReady: false, items: [row] };
      if (url.pathname === "/api/admin/plan-reviews/draft-fixture") {
        row.body = route.request().postDataJSON().body;
        row.message = route.request().postDataJSON().message ?? row.message;
        row.revision++;
        row.approved_revision = null;
      }
      if (url.pathname.endsWith("/approve"))
        row.approved_revision = row.revision;
      if (url.pathname.endsWith("/send"))
        row.sent_at = new Date().toISOString();
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(response),
      });
    });
    await page.goto(origin + "/learn/training");
    // Equipment is no longer asked, and a goal only appears for personalised plans.
    assert.equal(await page.getByLabel(/equipment/i).count(), 0);
    await page
      .getByLabel("What training have you done so far?")
      .fill("One year");
    for (const label of ["Pull-ups", "Dips", "Push-ups", "Muscle-ups"])
      await page.getByLabel(label, { exact: true }).fill("12");
    // Josh's age rule: under-13s cannot send; 13–17 need a guardian's agreement.
    const age = page.getByLabel("Your age");
    await age.selectOption("under-13");
    await expect(
      page.getByText("JathleteB training is for people aged 13 and over."),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Send my training details" }),
    ).toBeDisabled();
    await age.selectOption("13-17");
    await expect(
      page.getByLabel(/A parent or guardian has agreed/),
    ).toBeVisible();
    await age.selectOption("18+");
    await expect(
      page.getByLabel(/A parent or guardian has agreed/),
    ).toHaveCount(0);
    const weighted = page.getByRole("group", {
      name: "Do you want weighted calisthenics?",
    });
    await weighted.getByRole("radio", { name: "No" }).check();
    const injury = page.getByRole("group", {
      name: "Any current injuries or anything stopping you training?",
    });
    await expect(page.getByLabel(/Briefly, what is it/)).toHaveCount(0);
    await injury.getByRole("radio", { name: "Yes" }).check();
    await page.getByLabel(/Briefly, what is it/).fill("Sore elbow");
    await page.getByRole("radio", { name: /Routine PDF/ }).check();
    await expect(
      page.getByRole("group", { name: "What is your main goal?" }),
    ).toHaveCount(0);
    await page.getByRole("radio", { name: /Online coaching/ }).check();
    const goal = page.getByRole("group", { name: "What is your main goal?" });
    await expect(goal.getByRole("radio")).toHaveCount(3);
    for (const name of ["Endurance", "Strength", "Build muscle / look"])
      await expect(goal.getByRole("radio", { name })).toBeVisible();
    await goal.getByRole("radio", { name: "Endurance" }).check();
    // Customers are not offered AI drafting, so the intake has no consent box.
    await expect(
      page.getByRole("checkbox", { name: /Optional|AI/ }),
    ).toHaveCount(0);
    await expect(page.getByText(/Groq|AI service/)).toHaveCount(0);
    await page
      .getByRole("button", { name: "Send my training details" })
      .click();
    await expect(
      page.getByRole("heading", { name: "THANK YOU. JOSH HAS YOUR DETAILS." }),
    ).toBeVisible();
    await expect(
      page.getByText(
        /within 48 hours after you’ve both paid and submitted your training details/,
      ),
    ).toBeVisible();
    assert.equal(submitted.aiConsent, false);
    assert.equal(submitted.age, "18+");
    assert.equal(submitted.guardianConsent, undefined);
    assert.equal(submitted.goal, "endurance");
    assert.equal(submitted.weighted, false);
    assert.equal(submitted.injury, true);
    assert.equal(submitted.injuryNote, "Sore elbow");
    assert.equal("equipment" in submitted, false);
    coach = true;
    await page.goto(origin + "/learn/admin");
    await page
      .getByRole("button", { name: "Plan reviews", exact: true })
      .click();
    await page.getByLabel("Customer request").selectOption(row.intake_id);
    await expect(
      page.getByRole("alert").filter({ hasText: "Review this first" }),
    ).toBeVisible();
    await expect(page.getByText("Injury details")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Prepare AI draft for review" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Send approved plan to account" }),
    ).toBeDisabled();
    // Side-by-side comparison against the original programme.
    await expect(
      page.getByText(/Compare side by side · \d+ changed line/),
    ).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Original programme" }),
    ).toBeVisible();
    await page
      .getByLabel("Proposed plan and changes")
      .fill("Updated draft for review.");
    await page
      .getByRole("button", { name: "Use the standard message" })
      .click();
    await expect(page.getByLabel("Message to the customer")).toHaveValue(
      /^Hi Test, here’s your plan\./,
    );
    await expect(
      page.locator(".plan-compare-table .added", {
        hasText: "Updated draft for review.",
      }),
    ).toBeVisible();
    if (process.env.SCREENSHOT_DIR)
      await page.locator(".plan-compare").screenshot({
        path: `${process.env.SCREENSHOT_DIR}/compare-${width}.png`,
      });
    await expect(
      page.getByRole("button", { name: "Approve this version" }),
    ).toBeDisabled();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByRole("button", { name: "Approve this version" }).click();
    await page
      .getByRole("button", { name: "Send approved plan to account" })
      .click();
    await expect(
      page.getByRole("button", {
        name: "Email the customer their plan is ready",
      }),
    ).toBeVisible();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await page.close();
    console.log(`Training intake and review UI passed at ${width}px.`);
  }
} finally {
  await browser.close();
}
