import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CHECKOUT_STATECHART } from "./checkout.mjs";
import { SESSION_STATECHARTS } from "./session.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));

function renderDiagram(diagram) {
  const lines = ["```mermaid", "stateDiagram-v2"];
  for (const transition of diagram.transitions)
    lines.push(
      `  ${transition.from} --> ${transition.to} : ${transition.label}`,
    );
  lines.push("```");
  return lines.join("\n");
}

function renderDocument(diagrams) {
  const sections = diagrams.map(
    (diagram) =>
      `## ${diagram.title}\n\n${diagram.description}\n\n${renderDiagram(diagram)}`,
  );
  return `<!-- Generated from scripts/state-model by npm run state:charts. Do not edit by hand. -->\n\n${sections.join("\n\n")}\n`;
}

export function renderStatecharts() {
  return new Map([
    [
      "docs/state/checkout-return-states.md",
      renderDocument([CHECKOUT_STATECHART]),
    ],
    ["docs/state/session-lifecycle.md", renderDocument(SESSION_STATECHARTS)],
  ]);
}

function firstDifference(expected, actual) {
  const expectedLines = expected.split("\n");
  const actualLines = actual.split("\n");
  const length = Math.max(expectedLines.length, actualLines.length);
  for (let index = 0; index < length; index++) {
    if (expectedLines[index] !== actualLines[index])
      return {
        line: index + 1,
        expected: expectedLines[index] ?? "<missing>",
        actual: actualLines[index] ?? "<missing>",
      };
  }
  return null;
}

export function checkStatecharts({
  rootDirectory = root,
  render = renderStatecharts,
} = {}) {
  const mismatches = [];
  for (const [relativePath, expected] of render()) {
    const absolutePath = path.join(rootDirectory, relativePath);
    if (!existsSync(absolutePath)) {
      mismatches.push({
        path: relativePath,
        reason: "missing",
      });
      continue;
    }
    const actual = readFileSync(absolutePath, "utf8");
    if (actual !== expected)
      mismatches.push({
        path: relativePath,
        reason: "changed",
        difference: firstDifference(expected, actual),
      });
  }
  return {
    ok: mismatches.length === 0,
    checked: [...render().keys()].length,
    mismatches,
  };
}

export function writeStatecharts({
  rootDirectory = root,
  render = renderStatecharts,
} = {}) {
  const written = [];
  for (const [relativePath, content] of render()) {
    const absolutePath = path.join(rootDirectory, relativePath);
    mkdirSync(path.dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, content);
    written.push(relativePath);
  }
  return written;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.argv.includes("--check")) {
    const result = checkStatecharts();
    if (result.ok) {
      console.log(
        `Statecharts drift check passed: ${result.checked} files match the state model.`,
      );
    } else {
      for (const mismatch of result.mismatches) {
        if (mismatch.reason === "missing")
          console.error(`DRIFT ${mismatch.path}: file is missing`);
        else
          console.error(
            `DRIFT ${mismatch.path}: line ${mismatch.difference.line} expected ${JSON.stringify(mismatch.difference.expected)} got ${JSON.stringify(mismatch.difference.actual)}`,
          );
      }
      process.exitCode = 1;
    }
  } else {
    const written = writeStatecharts();
    console.log(
      `Generated statecharts from state model: ${written.join(", ")}`,
    );
  }
}
