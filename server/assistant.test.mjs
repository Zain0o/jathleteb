import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Stripe from "stripe";
import { openTestDatabase } from "./test-support/database.mjs";
import { buildApp } from "./app.mjs";
import { digest } from "./security.mjs";
import { classify } from "./assistant.mjs";

test("assistant routing: Josh's decisions are never answered, only handed on", () => {
  const handedOn = {
    "I want a refund": "refund",
    "Can I cancel my coaching?": "refund",
    "my shoulder hurts when I do dips": "injury",
    "I have an injury": "injury",
    "I think I'm on the wrong level": "plan-change",
    "can you change my plan": "plan-change",
    "am I ready for beginner?": "coaching-decision",
    "Can I join the waiting list": "coaching-decision",
    "what is the meaning of life": "unclear",
  };
  for (const [message, topic] of Object.entries(handedOn))
    assert.equal(classify(message).topic, topic, message);
  // Injury wins over everything else in the same message.
  assert.equal(
    classify("how much is coaching, my knee has pain").topic,
    "injury",
  );
  assert.equal(classify("I want a refund for coaching").topic, "refund");
  const answered = {
    "how much is the 12-week programme": "package",
    "what's included in coaching?": "package",
    "what do you sell": "package",
    "which level should I pick": "level",
    "how do I read my programme": "reading",
    "how do I do a pull-up": "exercise",
    "I'm struggling and tired": "encouragement",
    "are you a bot?": "identity",
  };
  for (const [message, topic] of Object.entries(answered))
    assert.equal(classify(message).topic, topic, message);
});

test("assistant route: approved answers, neutral handoff to Josh's queue, honest identity, server-only", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-asst-"));
  const db = await openTestDatabase();
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: false,
    mediaDirectory: directory,
    stripeWebhookSecret: "whsec_local_fixture",
  };
  const app = await buildApp({
    db,
    config,
    stripe: new Stripe("sk_test_local_fixture"),
    sendNotice: async () => {},
  });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  let ip = 0;
  async function actor(role) {
    const id = randomUUID(),
      token = randomUUID();
    if (role) {
      await db.query(
        "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,'Fixture person','unused',$3,true)",
        [id, `${id}@example.test`, role],
      );
      await db.query(
        "INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES($1,$2,'fixture',now()+interval '1 day')",
        [digest(token), id],
      );
    }
    return {
      id,
      call: (url, method = "GET", payload) =>
        app.inject({
          url,
          method,
          payload,
          remoteAddress: `127.0.4.${++ip}`,
          headers: {
            origin: config.origin,
            ...(role
              ? { cookie: `jathleteb=${token}`, "x-csrf-token": "fixture" }
              : {}),
          },
        }),
    };
  }
  const visitor = await actor(),
    customer = await actor("student"),
    other = await actor("student"),
    coach = await actor("coach");
  const ask = async (who, message) => {
    const r = await who.call("/api/assistant", "POST", { message });
    return { status: r.statusCode, ...r.json() };
  };

  // Packages and prices come from approved copy.
  const price = await ask(visitor, "how much is the 12-week programme?");
  assert.equal(price.kind, "answer");
  assert.match(price.reply, /£250/);
  assert.match(price.reply, /online coaching/); // recommendation rule
  assert.doesNotMatch(price.reply, /£\d+ (a|per) month/);
  const coaching = await ask(visitor, "how much is coaching?");
  assert.match(coaching.reply, /£200 for 4 weeks or £500 for 12 weeks/);

  // Honest about being automated, never claims to be Josh or a person.
  const who = await ask(visitor, "Are you a real person or a bot?");
  assert.equal(who.topic, "identity");
  assert.match(who.reply, /automated assistant, not Josh/);
  const josh = await ask(visitor, "are you Josh?");
  assert.match(josh.reply, /not Josh/);

  // Normal replies carry no AI branding.
  for (const text of [price.reply, coaching.reply])
    assert.doesNotMatch(text, /\bAI\b|language model|chatbot/i);

  // A logged-out visitor can't create a handoff; they get the site email.
  const anon = await ask(visitor, "I want a refund");
  assert.equal(anon.kind, "sign-in");
  assert.match(anon.reply, /sign in/);
  assert.equal(
    (await db.query("SELECT count(*)::int n FROM assistant_handoffs")).rows[0]
      .n,
    0,
  );

  // Decisions go to Josh with a neutral line; nothing is answered for him.
  for (const [message, topic] of [
    ["I'd like a refund please", "refund"],
    ["can you change my plan, it's too hard", "plan-change"],
    ["my knee has pain when I squat", "injury"],
    ["how do I do a pull-up", "exercise"],
    ["something totally unrelated", "unclear"],
  ]) {
    const r = await ask(customer, message);
    assert.equal(r.kind, "handoff", message);
    assert.equal(r.topic, topic);
    assert.match(
      r.reply,
      /I've passed this on and you'll hear back within 48 hours/,
    );
    assert.doesNotMatch(
      r.reply,
      /see what Josh|ask Josh|Josh will decide|Josh says/i,
    );
    assert.doesNotMatch(r.reply, /refund (is|will be)|approved|you will get/i);
  }
  const injury = await ask(customer, "I injured my wrist");
  assert.match(injury.reply, /don't train through pain/);

  // Coach queue: customers can't read it; Josh sees everything and resolves.
  assert.equal((await customer.call("/api/admin/handoffs")).statusCode, 403);
  assert.equal((await visitor.call("/api/admin/handoffs")).statusCode, 401);
  const queue = (await coach.call("/api/admin/handoffs")).json().items;
  assert.equal(queue.length, 6);
  assert.ok(queue.every((i) => i.email && i.due_at && !i.resolved_at));
  const first = queue[0];
  assert.equal(
    (await customer.call(`/api/admin/handoffs/${first.id}/resolve`, "POST"))
      .statusCode,
    403,
  );
  assert.equal(
    (await coach.call(`/api/admin/handoffs/${first.id}/resolve`, "POST"))
      .statusCode,
    200,
  );
  assert.equal(
    (await coach.call(`/api/admin/handoffs/${first.id}/resolve`, "POST"))
      .statusCode,
    404,
  );
  const after = (await coach.call("/api/admin/handoffs")).json().items;
  assert.equal(after.at(-1).id, first.id); // resolved sorts last

  // Another customer's queue is empty of their words; limits and validation.
  assert.equal(
    (await other.call("/api/assistant", "POST", { message: "x" })).statusCode,
    400,
  );
  assert.equal(
    (
      await other.call("/api/assistant", "POST", {
        message: "hello there",
        extra: 1,
      })
    ).statusCode,
    400,
  );
  for (let i = 0; i < 10; i++) await ask(other, `refund request ${i}`);
  assert.equal((await ask(other, "another refund")).status, 429);
});
