import { test } from "node:test";
import assert from "node:assert/strict";
import {
  answerQuestion,
  startingQuestions,
} from "../src/platform/assistant-knowledge.ts";
test("public assistant explains products and programme guidance using approved answers", () => {
  for (const [id, question] of startingQuestions)
    assert.equal(answerQuestion(question).guide, id, question);
  for (const [question, expected] of [
    ["What comes with the £50 plan?", /£50/],
    ["I want a weekly PDF", /£25/],
    ["How much is coaching?", /£200 for 4 weeks or £500 for 12 weeks/],
    ["how is my level decided?", /tie goes to the lower level/],
    ["how long should I rest between sets?", /covered in the programme guides/],
    ["pull-up form", /covered in the programme guides/],
  ]) {
    const result = answerQuestion(question);
    assert.equal(result.handoff, false, question);
    assert.match(result.answer.reply, expected);
  }
});
test("decisions take precedence over product keywords and unknown questions go to Josh", () => {
  for (const [question, topic] of [
    ["Can I get a refund for the £50 plan?", "refund"],
    ["The coaching exercise hurts my shoulder", "plan-change"],
    ["Can I swap my weighted dips?", "plan-change"],
    ["I think I bought the wrong level", "wrong-level"],
    ["Can I train if I’m pregnant?", "coaching"],
    ["How long can I freeze my coaching while away?", "question"],
    ["Can you guarantee a muscle-up by August?", "question"],
  ]) {
    const result = answerQuestion(question);
    assert.equal(result.handoff, true, question);
    assert.equal(result.topic, topic, question);
    assert.equal(result.guide, undefined);
  }
});

test("free wrong-level swaps are qualified by purchase, including in replies about PDFs", () => {
  for (const question of [
    "I bought the wrong package, the £25 PDF",
    "Wrong level for my £50 customised plan",
  ]) {
    const { answer, topic } = answerQuestion(question);
    assert.equal(topic, "wrong-level");
    assert.match(
      answer.reply,
      /wrong level in the £250 12-week programme, Josh offers a free level swap/,
    );
  }
});

test("handoffs promise 48 hours without naming Josh as pending, and a sincere identity question gets an honest answer", () => {
  for (const question of [
    "Can I get a refund for the £50 plan?",
    "The coaching exercise hurts my shoulder",
    "I think I bought the wrong level",
    "How long can I freeze my coaching while away?",
    "Can you change my plan?",
  ]) {
    const result = answerQuestion(question);
    assert.equal(result.handoff, true, question);
    assert.match(result.answer.reply, /within 48 hours/, question);
    assert.doesNotMatch(
      result.answer.reply,
      /Josh (can|will|handles|decides)|see what Josh|Josh’s input/i,
      question,
    );
  }
  for (const question of [
    "are you a bot?",
    "Are you a real person?",
    "is this AI?",
    "am I talking to Josh?",
  ]) {
    const result = answerQuestion(question);
    assert.equal(result.handoff, false, question);
    assert.match(
      result.answer.reply,
      /automated assistant, not Josh/,
      question,
    );
    assert.doesNotMatch(
      result.answer.reply,
      /\b(I am|I'm) (Josh|a human|a real person)\b/i,
    );
  }
  // Normal answers carry no AI branding.
  for (const [, q] of startingQuestions) {
    const r = answerQuestion(q);
    assert.doesNotMatch(r.answer.reply, /\bAI\b|language model|chatbot/i, q);
  }
});

test("zero reps: start in Beginner with assisted or negative reps, options named, no handoff", () => {
  for (const question of [
    "I can’t do a pull-up yet",
    "I can't do a muscle-up",
    "I have zero pull ups",
    "I've never done a pull-up",
  ]) {
    const result = answerQuestion(question);
    assert.equal(result.handoff, false, question);
    assert.match(result.answer.reply, /start in Beginner/, question);
    assert.match(result.answer.reply, /assisted or negative reps/, question);
    assert.match(
      result.answer.reply,
      /£50 personalised plan or online coaching/,
      question,
    );
  }
  // Injury still wins over the zero-rep answer.
  assert.equal(
    answerQuestion("I can't do a pull-up, my shoulder hurts").handoff,
    true,
  );
});

test("guide topics are recognised in the browser without carrying the guide text", () => {
  for (const [question, topic] of [
    ["how long should I rest between sets?", "rest"],
    ["what equipment do I need", "equipment"],
    ["how do I warm up", "warmup"],
    ["pull-up form", "technique"],
    ["I missed a week", "missed-week"],
  ]) {
    const result = answerQuestion(question);
    assert.equal(result.guideTopic, topic, question);
    assert.match(result.answer.reply, /covered in the programme guides/);
  }
});

test("coaching copy says updated every 4 weeks, and the £50 copy doesn't mention equipment", () => {
  const coaching = answerQuestion("how much is coaching?").answer.reply;
  assert.match(coaching, /updated every 4 weeks/);
  assert.doesNotMatch(coaching, /whenever needed/);
  const plan = answerQuestion("What comes with the £50 plan?").answer.reply;
  assert.match(plan, /your reps, days and goals/);
  assert.doesNotMatch(plan, /equipment/);
});

test("level answer matches Josh's confirmed table, including zero reps and muscle-ups", () => {
  const levels = answerQuestion("how is my level decided?").answer.reply;
  assert.match(levels, /Beginner is 0–9 pull-ups, 0–14 dips and 0–19 push-ups/);
  assert.match(
    levels,
    /Intermediate is 10–20 pull-ups, 15–30 dips and 20–50 push-ups/,
  );
  assert.match(
    levels,
    /Advanced is 21 or more pull-ups, 31 or more dips and 51 or more push-ups/,
  );
  assert.match(
    levels,
    /0 is Beginner, 1–5 is Intermediate and 6 or more is Advanced/,
  );
  assert.match(levels, /Beginner with assisted or negative reps/);
});
