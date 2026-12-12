import { test } from "node:test";
import assert from "node:assert/strict";
import {
  intakeSchema,
  coachingRules,
  goalGuidance,
  progressionRule,
} from "./training-policy.mjs";
import { turnaround } from "./plan-reviews.mjs";

const base = {
  experience: "Two years of bar training",
  days: 3,
  pullups: 12,
  dips: 20,
  pushups: 30,
  muscleups: 1,
  weighted: false,
  injury: false,
  needsDiscussion: false,
  aiConsent: false,
  offer: "coaching",
  goal: "strength",
};

test("customers are 13 or over, and under-18s need a parent's or guardian's agreement", () => {
  assert.equal(intakeSchema.safeParse({ ...base }).success, false);
  const young = intakeSchema.safeParse({ ...base, age: "under-13" });
  assert.equal(young.success, false);
  assert.match(JSON.stringify(young.error.issues), /aged 13 and over/);
  assert.equal(
    intakeSchema.safeParse({ ...base, age: "13-17" }).success,
    false,
  );
  assert.equal(
    intakeSchema.safeParse({ ...base, age: "13-17", guardianConsent: false })
      .success,
    false,
  );
  const teen = intakeSchema.parse({
    ...base,
    age: "13-17",
    guardianConsent: true,
  });
  assert.equal(teen.guardianConsent, true);
  const adult = intakeSchema.parse({
    ...base,
    age: "18+",
    guardianConsent: true,
  });
  assert.equal(adult.guardianConsent, undefined);
});

test("personalised plans are due within 48 hours, then show a late message with a new 48-hour time", () => {
  const created = Date.parse("2026-12-12T10:00:00Z");
  const row = {
    answers: { offer: "customised" },
    created_at: new Date(created).toISOString(),
    late_notice_at: null,
  };
  const hour = 3600 * 1000;
  assert.deepEqual(turnaround(row, false, created + hour), {
    expected_by: new Date(created + 48 * hour).toISOString(),
    late: false,
  });
  assert.deepEqual(turnaround(row, false, created + 49 * hour), {
    expected_by: new Date(created + 96 * hour).toISOString(),
    late: true,
  });
  const notice = created + 10 * hour;
  assert.deepEqual(
    turnaround(
      { ...row, late_notice_at: new Date(notice).toISOString() },
      false,
      created + 11 * hour,
    ),
    { expected_by: new Date(notice + 48 * hour).toISOString(), late: true },
  );
  // Delivered plans and fixed products make no turnaround promise.
  assert.deepEqual(turnaround(row, true, created + 49 * hour), {});
  assert.deepEqual(
    turnaround({ ...row, answers: { offer: "programme" } }, false, created),
    {},
  );
});

test("drafting rules carry Josh's goal guidance and his moving-up rule", () => {
  assert.match(coachingRules, /slightly comfortable/);
  assert.match(progressionRule, /top of the range in a session/);
  assert.match(coachingRules, /30 pull-up max does sets of 20–25/);
  assert.match(coachingRules, /drop sets and pyramid sets/);
  assert.match(
    goalGuidance.strength,
    /high pulls, pseudo push-ups and elevated pike push-ups/,
  );
  // Not answered yet: the draft asks Josh rather than inventing it.
  assert.equal(goalGuidance["build-muscle"], null);
  assert.match(coachingRules, /build muscle \/ look", ask Josh/);
});
