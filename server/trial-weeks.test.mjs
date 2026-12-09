import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openTestDatabase } from "./test-support/database.mjs";
import { buildApp } from "./app.mjs";
import { programmes } from "./programmes.mjs";

const OPEN = /^(Pull-ups|Dips|Squats)$/;

test("trial opens pull-ups, dips and squats in week 1 only, and the route leaks nothing else", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-trial-"));
  const db = await openTestDatabase();
  const app = await buildApp({
    db,
    config: {
      origin: "http://127.0.0.1:5173",
      production: false,
      devMail: false,
      mediaDirectory: directory,
    },
  });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  let ip = 0;
  for (const p of programmes.values()) {
    // Anonymous visitor, over the real route.
    const response = await app.inject({
      url: `/api/programmes/${p.key}/trial`,
      remoteAddress: `127.0.9.${++ip}`,
    });
    assert.equal(response.statusCode, 200, p.key);
    const { programme } = response.json();
    let body = response.body;

    // Weeks 1..12 each resolve to one phase; only week 1 may hold open rows.
    for (let week = 1; week <= 12; week++) {
      const phase = programme.phases.find(
        (x) => week >= x.from && week <= x.to,
      );
      assert.ok(phase, `${p.key} week ${week} has a phase`);
      const open = phase.days.flatMap((d) =>
        d.sections.flatMap((s) => s.rows.filter((r) => !r.locked)),
      );
      if (week === 1) {
        assert.ok(open.length >= 2 && open.length <= 3, `${p.key} week 1`);
        for (const r of open) assert.match(r.name, OPEN);
      } else
        assert.equal(open.length, 0, `${p.key} week ${week} must be locked`);
    }
    // Each phase column in the overview still lines up with a phase.
    assert.equal(programme.overview.phases.length, programme.phases.length);
    for (const d of programme.overview.days)
      assert.equal(d.cells.length, programme.phases.length);

    // Nothing from the paid source survives, except the open examples.
    const keep = new Set(
      programme.phases
        .flatMap((x) =>
          x.days.flatMap((d) => d.sections.flatMap((s) => s.rows)),
        )
        .filter((r) => !r.locked)
        .flatMap((r) => [r.name, r.prescription, r.rest ?? ""]),
    );
    // Remove the open examples first, so a secret that is merely a fragment of
    // one of them ("10 sets × 10 reps" inside "5–10 sets × 10 reps") doesn't count.
    for (const k of [...keep]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length))
      body = body.split(JSON.stringify(k).slice(1, -1)).join("");
    const secret = new Set();
    const add = (v) => {
      if (typeof v === "string" && v.length >= 4 && !keep.has(v)) secret.add(v);
    };
    for (const phase of p.phases)
      for (const day of phase.days) {
        add(day.focus);
        day.notes.forEach(add);
        for (const s of day.sections) {
          s.notes.forEach(add);
          for (const r of s.rows) [r.name, r.prescription, r.rest].forEach(add);
        }
      }
    for (const g of p.guidance) [g.heading, ...g.items].forEach(add);
    for (const phase of p.phases) phase.notes.forEach(add);
    for (const d of p.overview.days) d.cells.forEach(add);
    const leaks = [...secret].filter(
      (s) =>
        body.includes(JSON.stringify(s).slice(1, -1)) &&
        !/^(rest|full body)$/i.test(s),
    );
    assert.deepEqual(leaks, [], `${p.key} leaked`);
  }
});
