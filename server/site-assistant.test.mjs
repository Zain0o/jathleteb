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
    ["how long should I rest between sets?", /60–90 seconds/],
    ["pull-up form", /overhand grip/],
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
    ["I can’t do a pull-up yet", "coaching"],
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
