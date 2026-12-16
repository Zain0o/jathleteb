import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkStatecharts, renderStatecharts } from "./generate.mjs";
import { CHECKOUT_STATECHART } from "./checkout.mjs";
import { SESSION_STATECHARTS } from "./session.mjs";

test("statecharts: committed docs/state files match the generated model output", () => {
  const rendered = renderStatecharts();
  assert.equal(rendered.size, 2);
  for (const [, content] of rendered) {
    assert.match(content, /```mermaid\nstateDiagram-v2/);
  }
  const result = checkStatecharts();
  assert.equal(result.ok, true, JSON.stringify(result.mismatches));
  assert.equal(result.checked, 2);
});

test("statecharts: drift check reports missing and changed files", () => {
  const directory = mkdtempSync(
    path.join(os.tmpdir(), "jathleteb-statecharts-"),
  );
  try {
    mkdirSync(path.join(directory, "docs/state"), { recursive: true });
    const render = () =>
      new Map([
        ["docs/state/one.md", "expected one\n"],
        ["docs/state/two.md", "expected two\n"],
      ]);
    writeFileSync(path.join(directory, "docs/state/one.md"), "changed one\n");
    const result = checkStatecharts({ rootDirectory: directory, render });
    assert.equal(result.ok, false);
    assert.deepEqual(
      result.mismatches.map(({ path: mismatchPath, reason }) => [
        mismatchPath,
        reason,
      ]),
      [
        ["docs/state/one.md", "changed"],
        ["docs/state/two.md", "missing"],
      ],
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("statecharts: model diagrams expose checkout and session states", () => {
  assert.equal(CHECKOUT_STATECHART.states.includes("confirmed"), true);
  assert.equal(CHECKOUT_STATECHART.states.includes("notFound"), true);
  assert.equal(CHECKOUT_STATECHART.states.includes("waiting"), true);
  assert.equal(CHECKOUT_STATECHART.states.includes("stopped"), true);
  assert.equal(SESSION_STATECHARTS.length, 2);
  assert.equal(
    SESSION_STATECHARTS.some((chart) =>
      chart.transitions.some((transition) =>
        /stale 401/i.test(transition.label),
      ),
    ),
    true,
  );
  assert.equal(
    SESSION_STATECHARTS.some((chart) =>
      chart.transitions.some((transition) =>
        /logout revokes/i.test(transition.label),
      ),
    ),
    true,
  );
});
