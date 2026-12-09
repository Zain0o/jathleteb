import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openTestDatabase } from "./test-support/database.mjs";
import { buildApp } from "./app.mjs";
import { digest } from "./security.mjs";
import { programmes } from "./programmes.mjs";
import { trialProgramme } from "./trial.mjs";

test("the free trial never sends locked programme content", () => {
  for (const p of programmes.values()) {
    const trial = trialProgramme(p.key);
    const json = JSON.stringify(trial);
    const open = trial.phases.flatMap((phase, ph) =>
      phase.days.flatMap((d) =>
        d.sections.flatMap((s) =>
          s.rows.filter((r) => !r.locked).map((r) => ({ ph, name: r.name })),
        ),
      ),
    );
    // Only week-1 pull-ups, dips and squats, each at most once.
    assert.ok(open.length >= 2 && open.length <= 3, `${p.key}: ${open.length}`);
    assert.ok(open.every((o) => o.ph === 0));
    assert.deepEqual(
      [...new Set(open.map((o) => o.name))].sort(),
      open.map((o) => o.name).sort(),
    );
    for (const o of open) assert.match(o.name, /^(Pull-ups|Dips|Squats)$/);
    // Every locked row carries placeholders only, whatever the source said.
    for (const phase of trial.phases)
      for (const day of phase.days) {
        assert.equal(day.focus, "XXX");
        assert.deepEqual(day.notes, []);
        for (const section of day.sections) {
          assert.deepEqual(section.notes, []);
          for (const row of section.rows.filter((x) => x.locked)) {
            assert.equal(row.name, "XXX");
            assert.equal(row.prescription, "XXX");
            assert.ok(row.rest === undefined || row.rest === "XXX");
          }
        }
      }
    // Open examples come from sets × reps tables where the week has one.
    const squats = trial.phases[0].days
      .flatMap((d) => d.sections)
      .find((sec) => sec.rows.some((x) => !x.locked && x.name === "Squats"));
    if (
      squats &&
      p.phases[0].days.some((d) =>
        d.sections.some(
          (sec) =>
            sec.columns.length === 2 &&
            sec.rows.some((x) => x.name === "Squats"),
        ),
      )
    )
      assert.equal(squats.columns.length, 2, p.key);
    // No other exercise name, session focus, note or guidance text leaves the server.
    const unlocked = new Set(open.map((o) => o.name));
    for (const phase of p.phases)
      for (const day of phase.days) {
        assert.ok(
          !json.includes(`"${day.focus}"`) || day.focus === "Rest",
          `${p.key} focus ${day.focus}`,
        );
        for (const note of [...phase.notes, ...day.notes])
          assert.ok(!json.includes(note), note);
        for (const section of day.sections)
          for (const row of section.rows)
            if (!unlocked.has(row.name))
              assert.ok(
                !json.includes(row.name),
                `${p.key} leaked ${row.name}`,
              );
      }
    for (const g of p.guidance)
      for (const item of g.items) assert.ok(!json.includes(item));
    assert.equal(trial.trial, true);
    assert.equal(trial.source, undefined);
  }
  assert.equal(trialProgramme("unknown-key"), null);
});

test("customers message Josh, see his reply, and cannot read others' messages", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-support-"));
  const db = await openTestDatabase();
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: false,
    mediaDirectory: directory,
  };
  const app = await buildApp({ db, config, sendNotice: async () => {} });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  let ip = 0;
  const make = async (role = "student", verified = true) => {
    const id = randomUUID(),
      token = randomUUID();
    await db.query(
      "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,'Fixture','unused',$3,$4)",
      [id, `${id}@example.test`, role, verified],
    );
    await db.query(
      "INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES($1,$2,'fixture',now()+interval '1 day')",
      [digest(token), id],
    );
    return {
      id,
      call: (url, method = "GET", payload) =>
        app.inject({
          url,
          method,
          payload,
          remoteAddress: `127.0.5.${++ip}`,
          headers: {
            origin: config.origin,
            cookie: `jathleteb=${token}`,
            "x-csrf-token": "fixture",
          },
        }),
    };
  };
  // The trial is public; unknown programmes are 404.
  const trial = await app.inject(
    "/api/programmes/intermediate-5-day-weighted/trial",
  );
  assert.equal(trial.statusCode, 200);
  assert.equal(trial.json().programme.trial, true);
  assert.equal(
    (await app.inject("/api/programmes/nope/trial")).statusCode,
    404,
  );

  const customer = await make(),
    other = await make(),
    coach = await make("coach"),
    unverified = await make("student", false);
  const message = {
    topic: "wrong-level",
    message: "Week 1 felt far too easy.",
  };
  // Anonymous posts are refused (cross-site check or sign-in, whichever first).
  assert.ok(
    [401, 403].includes(
      (
        await app.inject({
          url: "/api/support",
          method: "POST",
          payload: message,
        })
      ).statusCode,
    ),
  );
  assert.equal(
    (await unverified.call("/api/support", "POST", message)).statusCode,
    403,
  );
  assert.equal(
    (
      await customer.call("/api/support", "POST", {
        ...message,
        topic: "discount",
      })
    ).statusCode,
    400,
  );
  const sent = await customer.call("/api/support", "POST", message);
  assert.equal(sent.statusCode, 200, sent.body);
  const id = sent.json().id;
  assert.equal(
    (await customer.call("/api/support")).json().requests[0].reply,
    null,
  );
  assert.deepEqual((await other.call("/api/support")).json().requests, []);
  // Only Josh replies.
  assert.equal(
    (await customer.call(`/api/admin/support/${id}`, "PUT", { reply: "Done" }))
      .statusCode,
    403,
  );
  const inbox = (await coach.call("/api/admin")).json().support;
  assert.equal(inbox[0].id, id);
  assert.equal(inbox[0].source, "customer");
  assert.equal(
    (
      await coach.call(`/api/admin/support/${id}`, "PUT", {
        reply: "I've moved you to intermediate.",
      })
    ).statusCode,
    200,
  );
  const mine = (await customer.call("/api/support")).json().requests[0];
  assert.equal(mine.reply, "I've moved you to intermediate.");
  assert.ok(mine.replied_at);
  assert.equal(
    (await coach.call(`/api/admin/support/not-a-uuid`, "PUT", { reply: "x" }))
      .statusCode,
    400,
  );
  // Only an explicit, authenticated assistant handoff reaches the same inbox.
  const handoff = {
    source: "assistant",
    requestId: randomUUID(),
    topic: "refund",
    message: "Can Josh review my refund request?",
  };
  const submit = (actor, body = handoff) =>
    actor.call("/api/support", "POST", body);
  assert.equal((await submit(unverified)).statusCode, 403);
  const first = await submit(customer);
  assert.equal(first.statusCode, 200, first.body);
  assert.deepEqual((await submit(customer)).json(), first.json());
  assert.equal((await submit(other)).statusCode, 409);
  assert.equal(
    (await submit(customer, { ...handoff, message: "A different request" }))
      .statusCode,
    409,
  );
  assert.deepEqual((await other.call("/api/support")).json().requests, []);
  const tickets = (await coach.call("/api/admin"))
    .json()
    .support.filter((item) => item.id === first.json().id);
  assert.equal(tickets.length, 1);
  assert.equal(tickets[0].source, "assistant");
  assert.equal(tickets[0].message, handoff.message);
});
