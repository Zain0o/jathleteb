import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("platform runner caps real processes at two, runs every file and propagates failure", () => {
  const root = mkdtempSync(join(tmpdir(), "platform-ci-"));
  try {
    mkdirSync(join(root, "server"));
    const files = Array.from({ length: 6 }, (_, i) => `server/${i}.test.mjs`);
    writeFileSync(
      join(root, "package.json"),
      JSON.stringify({
        scripts: { "test:platform": `node --test ${files.join(" ")}` },
      }),
    );
    files.forEach((file, i) => {
      writeFileSync(
        join(root, file),
        `import { test } from 'node:test';
import { appendFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
test('fixture ${i}', async () => {
  appendFileSync('events.jsonl', JSON.stringify({ id: ${i}, delta: 1 }) + '\\n');
  await setTimeout(200);
  appendFileSync('events.jsonl', JSON.stringify({ id: ${i}, delta: -1 }) + '\\n');
  if (${i} === 2) throw new Error('intentional fixture failure');
});`,
      );
    });
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("./platform-ci.mjs", import.meta.url))],
      { cwd: root, env, encoding: "utf8", timeout: 15000 },
    );
    assert.ifError(result.error);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    const events = readFileSync(join(root, "events.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    let active = 0;
    let peak = 0;
    for (const { delta } of events) {
      active += delta;
      peak = Math.max(peak, active);
      assert.ok(active >= 0 && active <= 2, `active workers: ${active}`);
    }
    assert.equal(peak, 2);
    assert.equal(active, 0);
    assert.deepEqual(
      events
        .filter(({ delta }) => delta === 1)
        .map(({ id }) => id)
        .sort(),
      [0, 1, 2, 3, 4, 5],
    );
    assert.equal(events.length, 12);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
