import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkinQuestions,
  composeCheckin,
} from "../src/platform/checkin-questions.ts";

test("check-ins ask Josh's questions, all optional, and keep only answered ones", () => {
  const labels = checkinQuestions.map(([, label]) => label);
  // Plan-builder answer 8.
  for (const label of ["How it felt", "Form videos", "Sessions missed"])
    assert.ok(labels.includes(label), label);
  // 4 December text.
  for (const label of [
    "Sessions completed",
    "What improved",
    "Too hard or too easy",
    "Sleep, energy and food",
    "Questions for Josh",
  ])
    assert.ok(labels.includes(label), label);
  // Health data stays out until the privacy notice covers it.
  assert.ok(!labels.some((l) => /pain|injur/i.test(l)));
  assert.equal(
    composeCheckin(() => null),
    "",
  );
  assert.equal(
    composeCheckin(() => "   "),
    "",
  );
  const answers = { missed: " Thursday, ill ", videos: "Pull-up set 2" };
  const message = composeCheckin((name) => answers[name]);
  assert.equal(
    message,
    "Sessions missed\nThursday, ill\n\nForm videos\nPull-up set 2",
  );
  // A single short answer still meets the server's 10-character minimum.
  assert.ok(composeCheckin((n) => (n === "felt" ? "ok" : "")).length >= 10);
});
