import { test } from "node:test";
import assert from "node:assert/strict";
import { goFurtherCopy as serverCopy } from "../server/assistant.mjs";
import { goFurtherCopy, wrongLevelCopy } from "../src/platform/recommend.ts";

test("recommendation copy: programme is complete, coaching goes further, wrong level is a free swap via Josh", () => {
  assert.match(goFurtherCopy, /programme is complete/);
  assert.match(goFurtherCopy, /online coaching/);
  // Never undersell the fixed programme or mention automation.
  assert.doesNotMatch(goFurtherCopy, /incomplete|not enough|limited|\bAI\b/i);
  assert.match(wrongLevelCopy, /wrong level/);
  assert.match(wrongLevelCopy, /message Josh/);
  assert.match(wrongLevelCopy, /free of charge/);
});

test("the assistant uses the same go-further copy as the site", () => {
  assert.equal(serverCopy, goFurtherCopy);
});
