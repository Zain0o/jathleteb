import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Stripe from "stripe";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { openTestDatabase } from "./test-support/database.mjs";
import { buildApp } from "./app.mjs";
import { rateLimitIp } from "./proxy.mjs";
import { SIGN_IN_ACCOUNT_LIMIT, SIGN_IN_ADDRESS_LIMIT } from "./auth.mjs";
import { seedCourses } from "./seed.mjs";
import { passwordHash } from "./security.mjs";

test("startup rejects missing production services and live keys in local preview", () => {
  const production = spawnSync(process.execPath, ["server/index.mjs"], {
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "production",
      APP_ORIGIN: "http://127.0.0.1:5173",
    },
    encoding: "utf8",
  });
  assert.notEqual(production.status, 0);
  assert.match(production.stderr, /Production requires HTTPS/);
  const live = spawnSync(process.execPath, ["server/index.mjs"], {
    env: {
      PATH: process.env.PATH,
      STRIPE_SECRET_KEY: "rk_live_local_fixture",
      ALLOW_LIVE_PAYMENTS: "1",
    },
    encoding: "utf8",
  });
  assert.notEqual(live.status, 0);
  assert.match(live.stderr, /Live payments are disabled/);
});

test("API limits stay active without rate-limiting public page assets", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-limits-"));
  const db = await openTestDatabase();
  const app = await buildApp({
    db,
    config: {
      origin: "http://127.0.0.1:5173",
      production: false,
      devMail: true,
      mediaDirectory: directory,
    },
  });
  app.get("/public-fixture", async () => ({ ok: true }));
  app.get("/api/conflict-fixture", async () => {
    throw Object.assign(new Error("private database constraint detail"), {
      code: "23505",
    });
  });
  for (const code of ["55P03", "57014", "40P01", "40001"])
    app.get(`/api/busy-${code}`, async () => {
      throw Object.assign(
        new Error("private database statement and relation"),
        { code },
      );
    });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  const conflict = await app.inject("/api/conflict-fixture");
  assert.equal(conflict.statusCode, 409);
  assert.deepEqual(conflict.json(), { error: "That record already exists." });
  for (const code of ["55P03", "57014", "40P01", "40001"]) {
    const busy = await app.inject(`/api/busy-${code}`);
    assert.equal(busy.statusCode, 503);
    assert.equal(busy.headers["retry-after"], "2");
    assert.match(busy.json().error, /busy/);
    assert.doesNotMatch(busy.body, /private database|relation/);
  }
  for (let i = 0; i < 185; i++)
    assert.equal((await app.inject("/public-fixture")).statusCode, 200);
  let limited = false;
  for (let i = 0; i < 185; i++)
    if ((await app.inject("/api/health")).statusCode === 429) limited = true;
  assert.equal(limited, true);
});

test("Cloudflare IP validation is opt-in and normalizes valid addresses", () => {
  const request = (value) => ({
    headers: { "cf-connecting-ip": value },
    ip: "192.0.2.1",
    raw: { socket: { remoteAddress: "192.0.2.1" } },
  });
  assert.equal(rateLimitIp(request("203.0.113.1"), {}), "192.0.2.1");
  assert.equal(
    rateLimitIp(request("203.0.113.1"), { trustCloudflareIp: true }),
    "203.0.113.1",
  );
  assert.equal(
    rateLimitIp(request("2001:0db8:0:0:0:0:0:1"), { trustCloudflareIp: true }),
    "2001:db8::",
  );
  for (const value of ["2001:db8::1", "2001:db8::2"])
    assert.equal(
      rateLimitIp(request(value), { trustCloudflareIp: true }),
      "2001:db8::",
    );
  assert.equal(
    rateLimitIp(request("::ffff:203.0.113.1"), { trustCloudflareIp: true }),
    "203.0.113.1",
  );
  assert.equal(
    rateLimitIp({ ...request(undefined), ip: "2001:db8::1234" }, {}),
    "2001:db8::",
  );
  for (const value of [
    undefined,
    "",
    "unknown",
    "1.2.3.4, 5.6.7.8",
    "1.2.3.4:80",
    ["1.2.3.4"],
    "fe80::1%eth0",
  ])
    assert.equal(
      rateLimitIp(request(value), { trustCloudflareIp: true }),
      "192.0.2.1",
    );
});

test("only a trusted proxy chain supplies the fallback client IP", async (t) => {
  const directory = await mkdtemp(
    path.join(os.tmpdir(), "jathleteb-proxy-chain-"),
  );
  const db = await openTestDatabase();
  const config = {
    origin: "http://127.0.0.1:5173",
    mediaDirectory: directory,
    trustedProxy: ["10.0.0.0/8"],
  };
  const app = await buildApp({ db, config });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  app.get("/api/fixture-ip", async (request) => ({
    ip: app.rateLimitIp(request),
  }));
  const ip = async (remoteAddress, header) =>
    (
      await app.inject({
        url: "/api/fixture-ip",
        remoteAddress,
        headers: {
          "x-forwarded-for": header,
          "cf-connecting-ip": "203.0.113.5",
        },
      })
    ).json().ip;
  const chain = "203.0.113.1, 192.0.2.20, 10.0.0.2";
  assert.equal(await ip("192.0.2.10", chain), "192.0.2.10");
  assert.equal(await ip("10.0.0.1", chain), "192.0.2.20");
  config.trustCloudflareIp = true;
  assert.equal(await ip("10.0.0.1", chain), "203.0.113.5");
  assert.equal(
    rateLimitIp(
      {
        ip: "unknown",
        headers: {},
        raw: { socket: { remoteAddress: "2001:db8::1234" } },
      },
      config,
    ),
    "2001:db8::",
  );
});

test("proxy opt-in separates login and API buckets; Stripe survives visitor exhaustion", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-proxy-"));
  const db = await openTestDatabase();
  t.after(async () => {
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  for (const trustCloudflareIp of [false, true]) {
    await t.test(
      trustCloudflareIp ? "trusted Cloudflare" : "headers ignored by default",
      async () => {
        const stripe = new Stripe("sk_test_local_fixture");
        const secret = "whsec_proxy_fixture";
        const app = await buildApp({
          db,
          stripe,
          config: {
            origin: "http://127.0.0.1:5173",
            devMail: true,
            mediaDirectory: directory,
            trustCloudflareIp,
            stripeWebhookSecret: secret,
          },
        });
        try {
          const headers = (ip) => ({
            origin: "http://127.0.0.1:5173",
            "cf-connecting-ip": ip,
            "x-forwarded-for": ip,
          });
          const login = (ip, email) =>
            app.inject({
              method: "POST",
              url: "/api/auth/login",
              headers: headers(ip),
              payload: {
                email,
                password: "wrong-password-123",
              },
            });
          for (let i = 0; i < SIGN_IN_ACCOUNT_LIMIT.max; i++)
            assert.equal(
              (await login("203.0.113.1", "absent@example.com")).statusCode,
              401,
            );
          // Account failures are keyed on the email, not the client address.
          assert.equal(
            (await login("203.0.113.1", "absent@example.com")).statusCode,
            429,
          );
          assert.equal(
            (await login("203.0.113.2", "absent@example.com")).statusCode,
            429,
          );
          // Spraying many accounts eventually hits the per-address backstop.
          let addressLimitedAt;
          for (let i = 0; i < 100; i++) {
            const status = (
              await login("203.0.113.1", `spray-${i}@example.com`)
            ).statusCode;
            if (status === 429) {
              addressLimitedAt = i;
              break;
            }
            assert.equal(status, 401);
          }
          assert.notEqual(addressLimitedAt, undefined);
          assert.equal(
            (await login("203.0.113.2", "separate@example.com")).statusCode,
            trustCloudflareIp ? 401 : 429,
          );
          const health = (ip) =>
            app.inject({ url: "/api/health", headers: headers(ip) });
          for (let i = 0; i < 180; i++)
            assert.equal((await health("203.0.113.1")).statusCode, 200);
          // Blocked visitor traffic must not consume even the webhook's larger quota.
          for (let i = 0; i < 1005; i++)
            assert.equal((await health("203.0.113.1")).statusCode, 429);
          assert.equal(
            (await health("203.0.113.2")).statusCode,
            trustCloudflareIp ? 200 : 429,
          );
          const payload = JSON.stringify({
            id: `evt_proxy_${trustCloudflareIp}`,
            type: "fixture.ignored",
            livemode: false,
            data: { object: { id: "fixture" } },
          });
          const webhook = (signature) =>
            app.inject({
              method: "POST",
              url: "/api/stripe/webhook",
              payload,
              headers: {
                ...headers("203.0.113.1"),
                "content-type": "application/json",
                "stripe-signature": signature,
              },
            });
          assert.equal((await webhook("invalid")).statusCode, 400);
          const signature = stripe.webhooks.generateTestHeaderString({
            payload,
            secret,
          });
          assert.equal((await webhook(signature)).statusCode, 200);
          assert.equal((await webhook(signature)).statusCode, 200);
        } finally {
          await app.close();
        }
      },
    );
  }
});

test("sign-in limits failures per account and keeps a per-address backstop", async (t) => {
  const directory = await mkdtemp(
    path.join(os.tmpdir(), "jathleteb-signin-limits-"),
  );
  const db = await openTestDatabase();
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    mediaDirectory: directory,
  };
  const app = await buildApp({ db, config });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  const password = "Correct horse battery staple!";
  const hash = await passwordHash(password);
  for (const email of [
    "account-a@example.test",
    "account-b@example.test",
    "account-c@example.test",
  ])
    await db.query(
      "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,'Sign-in fixture',$3,'student',true)",
      [randomUUID(), email, hash],
    );
  const login = (
    email,
    { password: candidate = "wrong-password-123", ip, headers = {} } = {},
  ) =>
    app.inject({
      method: "POST",
      url: "/api/auth/login",
      remoteAddress: ip,
      headers: { origin: config.origin, ...headers },
      payload: { email, password: candidate },
    });

  // Failed attempts against one account lock that account only.
  const sharedIp = "203.0.113.10";
  for (let i = 0; i < SIGN_IN_ACCOUNT_LIMIT.max; i++) {
    const failed = await login("account-a@example.test", {
      ip: sharedIp,
      headers: {
        "x-forwarded-for": `198.51.100.${i + 1}`,
        "cf-connecting-ip": `198.51.100.${i + 1}`,
      },
    });
    assert.equal(failed.statusCode, 401);
    assert.deepEqual(failed.json(), {
      error: "Email or password is incorrect.",
    });
  }
  const blocked = await login("account-a@example.test", {
    password,
    ip: sharedIp,
  });
  assert.equal(blocked.statusCode, 429);
  assert.match(
    blocked.json().error,
    /^Rate limit exceeded, retry in \d+ minutes$/,
  );
  // Normalised email (case-insensitive) is the same account bucket.
  assert.equal(
    (
      await login("ACCOUNT-A@example.test", {
        password,
        ip: "203.0.113.20",
      })
    ).statusCode,
    429,
  );
  // Another account from the same client address still signs in.
  const other = await login("account-b@example.test", {
    password,
    ip: sharedIp,
  });
  assert.equal(other.statusCode, 200, other.body);
  assert.equal(other.json().user.email, "account-b@example.test");

  // Successful sign-ins do not consume the account's failure quota.
  for (let i = 0; i < SIGN_IN_ACCOUNT_LIMIT.max + 1; i++) {
    const success = await login("account-b@example.test", {
      password,
      ip: "203.0.113.50",
    });
    assert.equal(success.statusCode, 200, success.body);
  }

  // Unknown and known emails get the same status and message.
  const knownWrong = await login("account-c@example.test", {
    ip: "203.0.113.30",
  });
  const unknownWrong = await login("nobody@example.test", {
    ip: "203.0.113.40",
  });
  assert.equal(knownWrong.statusCode, 401);
  assert.equal(unknownWrong.statusCode, 401);
  assert.deepEqual(knownWrong.json(), unknownWrong.json());
  for (let i = 1; i < SIGN_IN_ACCOUNT_LIMIT.max; i++) {
    assert.equal(
      (await login("account-c@example.test", { ip: "203.0.113.30" }))
        .statusCode,
      401,
    );
    assert.equal(
      (await login("nobody@example.test", { ip: "203.0.113.40" })).statusCode,
      401,
    );
  }
  const knownLocked = await login("account-c@example.test", {
    password,
    ip: "203.0.113.30",
  });
  const unknownLocked = await login("nobody@example.test", {
    password,
    ip: "203.0.113.40",
  });
  assert.equal(knownLocked.statusCode, 429);
  assert.equal(unknownLocked.statusCode, 429);
  assert.equal(knownLocked.json().error, unknownLocked.json().error);

  // One client spraying many emails is stopped by the looser address cap,
  // and spoofed forwarding headers do not move it to another bucket.
  const sprayIp = "203.0.113.60";
  for (let i = 0; i < SIGN_IN_ADDRESS_LIMIT.max; i++) {
    const sprayed = await login(`spray-${i}@example.test`, {
      ip: sprayIp,
      headers: {
        "x-forwarded-for": `198.51.100.${i + 1}`,
        "cf-connecting-ip": `198.51.100.${i + 1}`,
      },
    });
    assert.equal(sprayed.statusCode, 401, `spray attempt ${i}`);
  }
  const sprayLimited = await login("spray-over@example.test", {
    ip: sprayIp,
    headers: {
      "x-forwarded-for": "198.51.100.250",
      "cf-connecting-ip": "198.51.100.250",
    },
  });
  assert.equal(sprayLimited.statusCode, 429);
  assert.match(sprayLimited.json().error, /^Rate limit exceeded/);
});

test("accounts, access, coaching, private media and payment fulfilment", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-test-"));
  const db = await openTestDatabase();
  await seedCourses(db);
  const outbox = [];
  const notices = [];
  let noticesDown = false;
  let checkoutCount = 0;
  const stripe = new Stripe("sk_test_local_fixture");
  let lastCheckout;
  stripe.checkout.sessions.create = async (params) => {
    lastCheckout = params;
    return {
      id: `cs_fixture_${++checkoutCount}`,
      status: "open",
      url: "https://checkout.stripe.com/c/pay/fixture",
    };
  };
  stripe.checkout.sessions.retrieve = async (id) => ({
    id,
    status: "open",
    url: "https://checkout.stripe.com/c/pay/fixture",
  });
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: true,
    mediaDirectory: directory,
    mediaMaxMb: 1,
    stripeWebhookSecret: "whsec_local_fixture",
  };
  const app = await buildApp({
    db,
    config,
    stripe,
    sendMail: async (email, purpose, url) =>
      outbox.push({ email, purpose, url }),
    sendNotice: async (email, subject, text) => {
      if (noticesDown) throw new Error("mail provider unavailable");
      notices.push({ email, subject, text });
    },
  });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  const client = () => ({
    cookie: "",
    csrf: "",
    async request(url, method = "GET", body, extra = {}) {
      const response = await app.inject({
        url,
        method,
        headers: {
          origin: config.origin,
          ...(this.cookie ? { cookie: this.cookie } : {}),
          ...(this.csrf ? { "x-csrf-token": this.csrf } : {}),
          ...extra,
        },
        ...(body === undefined ? {} : { payload: body }),
      });
      if (response.cookies[0])
        this.cookie = `${response.cookies[0].name}=${response.cookies[0].value}`;
      const data =
        method !== "HEAD" &&
        response.body &&
        response.headers["content-type"]?.includes("application/json")
          ? response.json()
          : null;
      if (data?.csrf) this.csrf = data.csrf;
      return { status: response.statusCode, data, response };
    },
  });
  const alice = client(),
    bob = client(),
    coach = client(),
    anon = client();
  await t.test(
    "sign-up never accepts an elevated role; authenticated cookies are HttpOnly",
    async () => {
      const r = await alice.request("/api/auth/register", "POST", {
        email: "alice@example.test",
        name: "Alice",
        password: "A long sample password!",
        role: "coach",
      });
      assert.equal(r.status, 200);
      assert.equal(r.data.user.role, "student");
      assert.match(r.response.headers["set-cookie"], /HttpOnly/);
      assert.match(r.response.headers["set-cookie"], /SameSite=Lax/);
      assert.equal(
        (
          await bob.request("/api/auth/register", "POST", {
            email: "bob@example.test",
            name: "Bob",
            password: "Another sample password!",
          })
        ).status,
        200,
      );
      assert.equal((await alice.request("/api/admin")).status, 403);
      assert.equal((await anon.request("/api/admin")).status, 401);
    },
  );
  await t.test(
    "course and progress access are enforced by the server",
    async () => {
      assert.equal((await alice.request("/api/courses/beginner")).status, 403);
      assert.equal(
        (await alice.request("/api/courses/beginner/enrol", "POST", {})).status,
        200,
      );
      assert.equal(
        (await alice.request("/api/courses/beginner")).data.lessons.length,
        4,
      );
      assert.equal(
        (
          await bob.request("/api/lessons/beginner-1/progress", "PUT", {
            completed: true,
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await alice.request("/api/lessons/beginner-1/progress", "PUT", {
            completed: true,
          })
        ).status,
        200,
      );
      const enrolled = (await alice.request("/api/dashboard")).data.courses[0];
      assert.equal(enrolled.completed, 1);
      assert.deepEqual(
        enrolled.outline.slice(0, 2).map((lesson) => lesson.completed),
        [true, false],
      );
      assert.equal(
        (await bob.request("/api/dashboard")).data.courses.length,
        0,
      );
    },
  );
  await t.test(
    "CSRF, origin and forged identities fail; user records stay isolated",
    async () => {
      const workout = {
        title: "Strength session",
        day: "2026-10-29",
        notes: "Sample",
        exercises: [{ name: "Push-up", sets: 3, reps: 8 }],
        user_id: "forged",
      };
      assert.equal(
        (
          await alice.request("/api/workouts", "POST", workout, {
            "x-csrf-token": "invalid",
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await alice.request("/api/workouts", "POST", workout, {
            origin: "https://attacker.invalid",
          })
        ).status,
        403,
      );
      const r = await alice.request("/api/workouts", "POST", workout);
      assert.equal(r.status, 200);
      assert.equal(
        (await bob.request("/api/dashboard")).data.workouts.length,
        0,
      );
      await bob.request(`/api/workouts/${r.data.id}`, "DELETE");
      const saved = (await alice.request("/api/dashboard")).data.workouts;
      assert.equal(saved.length, 1);
      // Calendar dates stay date-only so no time zone can shift the day.
      assert.equal(saved[0].day, "2026-10-29");
      assert.equal("user_id" in saved[0], false);
      assert.equal(
        (
          await alice.request("/api/skills", "POST", {
            name: "Pull-ups",
            value: -1,
            unit: "reps",
            day: "2026-10-29",
          })
        ).status,
        400,
      );
      const skill = await alice.request("/api/skills", "POST", {
        name: "Pull-ups",
        value: 8,
        unit: "reps",
        day: "2026-10-29",
      });
      assert.equal(skill.status, 200);
      // A later record from the same day is listed first, so it is the latest.
      const later = await alice.request("/api/skills", "POST", {
        name: "Pull-ups",
        value: 10,
        unit: "reps",
        day: "2026-10-29",
      });
      assert.deepEqual(
        (await alice.request("/api/dashboard")).data.skills.map((s) => s.id),
        [later.data.id, skill.data.id],
      );
      await alice.request(`/api/skills/${later.data.id}`, "DELETE");
      await bob.request(`/api/skills/${skill.data.id}`, "DELETE");
      assert.equal(
        (await alice.request("/api/dashboard")).data.skills.length,
        1,
      );
      assert.equal(
        (await alice.request(`/api/skills/${skill.data.id}`, "DELETE")).status,
        200,
      );
      assert.equal(
        (await alice.request("/api/dashboard")).data.skills.length,
        0,
      );
    },
  );
  await t.test(
    "coach feedback is visible only in the owning student dashboard",
    async () => {
      await db.query(
        "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,$3,$4,'coach',true)",
        [
          randomUUID(),
          "coach@example.test",
          "Josh",
          await passwordHash("Coach fixture password!"),
        ],
      );
      assert.equal(
        (
          await coach.request("/api/auth/login", "POST", {
            email: "coach@example.test",
            password: "Coach fixture password!",
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await bob.request("/api/checkins", "POST", {
            week: "2026-10-26",
            message: "Training went really well.",
          })
        ).status,
        403,
      );
      // Sample enrolment is not a paid coaching entitlement. Existing check-ins
      // can still be reviewed privately even after a coaching plan expires.
      assert.equal(
        (
          await alice.request("/api/checkins", "POST", {
            week: "2026-10-26",
            message: "Training went really well.",
          })
        ).status,
        403,
      );
      await db.query(
        "INSERT INTO checkins(id,user_id,week,message) VALUES($1,$2,'2026-10-26','An existing coaching check-in.')",
        [randomUUID(), (await alice.request("/api/session")).data.user.id],
      );
      const c = (await coach.request("/api/admin")).data.checkins[0];
      assert.equal(c.name, "Alice");
      assert.equal(c.week, "2026-10-26");
      assert.equal(
        (
          await bob.request(`/api/admin/checkins/${c.id}`, "PUT", {
            feedback: "Forged feedback",
          })
        ).status,
        403,
      );
      await coach.request(`/api/admin/checkins/${c.id}`, "PUT", {
        feedback: "Keep recording your sessions.",
      });
      assert.equal(
        (await alice.request("/api/dashboard")).data.checkins[0].feedback,
        "Keep recording your sessions.",
      );
      assert.equal(
        (await bob.request("/api/dashboard")).data.checkins.length,
        0,
      );
    },
  );
  let mediaId;
  await t.test(
    "media uploads reject scripts and students; protected PDF requires enrolment",
    async () => {
      async function upload(who, mime, content) {
        const boundary = "jathletebfixture";
        return who.request(
          "/api/admin/media",
          "POST",
          Buffer.from(
            `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="sample.pdf"\r\nContent-Type: ${mime}\r\n\r\n${content}\r\n--${boundary}--\r\n`,
          ),
          { "content-type": `multipart/form-data; boundary=${boundary}` },
        );
      }
      assert.equal(
        (await upload(alice, "application/pdf", "%PDF-1.4 sample")).status,
        403,
      );
      assert.equal(
        (await upload(coach, "application/pdf", "<script>alert(1)</script>"))
          .status,
        400,
      );
      // The configured per-file limit is published to the studio and enforced
      // on the upload itself, so nothing oversized reaches storage.
      assert.equal(
        (await coach.request("/api/admin")).data.limits.mediaMaxMb,
        1,
      );
      const oversized = await upload(
        coach,
        "application/pdf",
        "%PDF-1.4\n" + "x".repeat(1024 * 1024 + 10),
      );
      assert.equal(oversized.status, 413);
      assert.match(oversized.data.error, /limit is 1 MB per file/);
      assert.equal(
        (await db.query("SELECT count(*)::int AS n FROM media")).rows[0].n,
        0,
      );
      await assert.rejects(
        buildApp({ db, config: { ...config, mediaMaxMb: 0 } }),
        /MEDIA_MAX_MB/,
      );
      const r = await upload(
        coach,
        "application/pdf",
        "%PDF-1.4\nSample preview\n%%EOF",
      );
      assert.equal(r.status, 201);
      mediaId = r.data.id;
      await db.query(
        "UPDATE lessons SET resource_id=$1 WHERE id='beginner-1'",
        [mediaId],
      );
      assert.equal((await anon.request(`/api/media/${mediaId}`)).status, 401);
      assert.equal((await bob.request(`/api/media/${mediaId}`)).status, 403);
      const file = await alice.request(`/api/media/${mediaId}`);
      assert.equal(file.status, 200);
      assert.equal(file.response.headers["cache-control"], "private, no-store");
      const range = await alice.request(
        `/api/media/${mediaId}`,
        "GET",
        undefined,
        { range: "bytes=0-4" },
      );
      assert.equal(range.status, 206);
      assert.equal(range.response.body, "%PDF-");
    },
  );
  await t.test(
    "video grants are session-bound, expire, enforce enrolment and restrict concurrent devices",
    async () => {
      const id = randomUUID();
      const bytes = Buffer.from("0000ftypisom fixture video data");
      await writeFile(path.join(directory, id), bytes);
      await db.query(
        "INSERT INTO media(id,filename,original_name,mime,size) VALUES($1,$1,$2,$3,$4)",
        [id, "lesson.mp4", "video/mp4", bytes.length],
      );
      await db.query("UPDATE lessons SET video_id=$1 WHERE id='beginner-1'", [
        id,
      ]);
      const endpoint = `/api/media/${id}/playback`;
      assert.equal((await anon.request(endpoint, "POST", {})).status, 401);
      assert.equal((await bob.request(endpoint, "POST", {})).status, 403);
      assert.equal((await alice.request(`/api/media/${id}`)).status, 400);
      assert.equal(
        (
          await alice.request(
            endpoint,
            "POST",
            {},
            { "x-csrf-token": "forged" },
          )
        ).status,
        403,
      );
      const previous = await alice.request(endpoint, "POST", {});
      const grant = await alice.request(endpoint, "POST", {});
      assert.equal((await alice.request(previous.data.url)).status, 403);
      assert.equal(
        (
          await alice.request(endpoint, "DELETE", {
            playbackToken: previous.data.playbackToken,
          })
        ).status,
        200,
      );
      const remaining = (
        await db.query(
          "SELECT extract(epoch FROM expires_at-now())::float8 AS seconds FROM video_playback WHERE media_id=$1",
          [id],
        )
      ).rows[0].seconds;
      assert.ok(remaining > 85 && remaining <= 90);
      assert.equal(grant.status, 200);
      assert.match(grant.data.watermark, /^Alice · /);
      assert.ok(!grant.data.watermark.includes("@"));
      const url = grant.data.url,
        playbackToken = grant.data.playbackToken;
      assert.equal((await anon.request(url)).status, 401);
      assert.equal((await bob.request(url)).status, 403);
      await bob.request("/api/courses/beginner/enrol", "POST", {});
      assert.equal(
        (await bob.request(url)).status,
        403,
        "Even another enrolled account cannot reuse the grant.",
      );
      await db.query(
        "DELETE FROM enrolments WHERE user_id=(SELECT id FROM users WHERE email='bob@example.test') AND course_id='beginner'",
      );
      assert.equal((await anon.request(url, "HEAD")).status, 401);
      assert.equal(
        (await alice.request(`/api/media/${id}?playback=${"A".repeat(43)}`))
          .status,
        403,
      );
      assert.equal((await alice.request(url)).status, 200);
      assert.equal((await alice.request(url, "HEAD")).status, 200);
      const range = await alice.request(url, "GET", undefined, {
        range: "bytes=0-7",
      });
      assert.equal(range.status, 206);
      assert.equal(range.response.body, "0000ftyp");
      assert.equal(
        range.response.headers["cache-control"],
        "private, no-store",
      );
      assert.equal(
        (await alice.request(endpoint, "PUT", { playbackToken })).status,
        200,
      );
      const device = client();
      await device.request("/api/auth/login", "POST", {
        email: "alice@example.test",
        password: "A long sample password!",
      });
      assert.equal((await device.request(url)).status, 403);
      assert.equal((await device.request(endpoint, "POST", {})).status, 423);
      await db.query(
        "UPDATE video_playback SET expires_at=now()-interval '1 second' WHERE media_id=$1",
        [id],
      );
      assert.equal((await alice.request(url)).status, 403);
      assert.equal(
        (await alice.request(endpoint, "PUT", { playbackToken })).status,
        403,
      );
      const next = await device.request(endpoint, "POST", {});
      assert.equal(next.status, 200);
      assert.equal((await device.request(next.data.url)).status, 200);
      await db.query(
        "UPDATE enrolments SET active=false WHERE user_id=(SELECT id FROM users WHERE email='alice@example.test') AND course_id='beginner'",
      );
      assert.equal((await device.request(next.data.url)).status, 403);
      assert.equal(
        (
          await device.request(endpoint, "PUT", {
            playbackToken: next.data.playbackToken,
          })
        ).status,
        403,
      );
      await db.query(
        "UPDATE enrolments SET active=true WHERE user_id=(SELECT id FROM users WHERE email='alice@example.test') AND course_id='beginner'",
      );
      assert.equal(
        (
          await device.request(endpoint, "DELETE", {
            playbackToken: next.data.playbackToken,
          })
        ).status,
        200,
      );
      assert.equal((await device.request(next.data.url)).status, 403);
      const final = await device.request(endpoint, "POST", {});
      await device.request("/api/auth/logout", "POST", {});
      assert.equal((await device.request(final.data.url)).status, 401);
      assert.equal(
        (await db.query("SELECT 1 FROM video_playback WHERE media_id=$1", [id]))
          .rows.length,
        0,
      );
    },
  );
  await t.test(
    "email verification and reset tokens are single-use; reset revokes existing sessions",
    async () => {
      const verify = outbox.find(
        (m) => m.email === "alice@example.test" && m.purpose === "verify",
      );
      const value = new URL(verify.url).searchParams.get("token");
      assert.equal(
        (await alice.request("/api/auth/verify", "POST", { token: value }))
          .status,
        200,
      );
      assert.equal(
        (await alice.request("/api/auth/verify", "POST", { token: value }))
          .status,
        400,
      );
      assert.equal(
        (await alice.request("/api/session")).data.user.verified,
        true,
      );
    },
  );
  let courseId, orderId;
  const webhook = async (event) => {
    const payload = JSON.stringify({ livemode: false, ...event });
    const signature = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: config.stripeWebhookSecret,
    });
    const response = await anon.request(
      "/api/stripe/webhook",
      "POST",
      payload,
      {
        "content-type": "application/json",
        "stripe-signature": signature,
      },
    );
    await app.purchaseConfirmations.run();
    return response;
  };
  await t.test(
    "only signed paid webhook grants access; repeats are idempotent; refunds revoke it",
    async () => {
      const c = await coach.request("/api/admin/courses", "POST", {
        title: "Private paid fixture",
        level: "beginner",
        description: "Only a test programme for verification.",
        image: "/images/athlete.webp",
        sample: false,
        coaching: false,
        published: true,
        price_id: "price_fixture",
      });
      assert.equal(c.status, 200);
      courseId = c.data.id;
      assert.equal(
        (await alice.request(`/api/courses/${courseId}/enrol`, "POST", {}))
          .status,
        403,
      );
      // A purchase cannot start until the customer accepts the purchase terms.
      for (const body of [{ courseId }, { courseId, consent: "true" }])
        assert.equal(
          (await alice.request("/api/checkout", "POST", body)).status,
          400,
        );
      assert.equal(
        (await db.query("SELECT 1 FROM orders WHERE course_id=$1", [courseId]))
          .rows.length,
        0,
      );
      assert.equal(
        (
          await alice.request("/api/checkout", "POST", {
            consent: true,
            courseId,
          })
        ).status,
        200,
      );
      const pendingOrder = (await alice.request("/api/dashboard")).data
        .orders[0];
      orderId = pendingOrder.id;
      // The agreed purchase terms are shown on the payment page and the
      // accepted version is kept with the order.
      assert.match(lastCheckout.custom_text.submit.message, /no refunds/);
      const consent = (
        await db.query(
          "SELECT consent_at,consent_version FROM orders WHERE id=$1",
          [orderId],
        )
      ).rows[0];
      assert.ok(consent.consent_at);
      assert.match(consent.consent_version, /^\d{4}-\d{2}-\d{2}$/);
      // Purchase history names the programme rather than exposing its ID.
      assert.equal(pendingOrder.title, "Private paid fixture");
      // The return address names the order so the account page can report on
      // exactly that payment.
      assert.equal(
        lastCheckout.success_url,
        `${config.origin}/learn/account?checkout=success&order=${orderId}`,
      );
      assert.equal(
        (
          await alice.request("/api/checkout", "POST", {
            consent: true,
            courseId,
          })
        ).status,
        200,
      );
      assert.equal(
        checkoutCount,
        1,
        "Repeated checkout resumes the existing session.",
      );
      assert.equal(
        (await alice.request(`/api/courses/${courseId}`)).status,
        403,
      );
      assert.equal(
        (
          await anon.request("/api/stripe/webhook", "POST", {
            type: "checkout.session.completed",
          })
        ).status,
        400,
      );
      const object = {
        id: "cs_fixture_1",
        metadata: { orderId },
        mode: "payment",
        client_reference_id: orderId,
        livemode: false,
        payment_status: "unpaid",
        amount_total: 2500,
        currency: "gbp",
        payment_intent: "pi_fixture",
      };
      assert.equal(
        (
          await webhook({
            id: "evt_unpaid",
            type: "checkout.session.completed",
            data: { object },
          })
        ).status,
        200,
      );
      assert.equal(
        (await alice.request(`/api/courses/${courseId}`)).status,
        403,
      );
      object.payment_status = "paid";
      const event = {
        id: "evt_paid",
        type: "checkout.session.async_payment_succeeded",
        data: { object },
      };
      // Validation errors must leave the event ID available for a corrected retry.
      for (const change of [
        { mode: "subscription" },
        { client_reference_id: "wrong" },
        { livemode: true },
        { amount_total: 0 },
        { currency: null },
      ]) {
        assert.equal(
          (
            await webhook({
              ...event,
              data: { object: { ...object, ...change } },
            })
          ).status,
          400,
        );
      }
      assert.equal((await webhook({ ...event, livemode: true })).status, 400);
      assert.equal(
        (await db.query("SELECT status FROM orders WHERE id=$1", [orderId]))
          .rows[0].status,
        "pending",
      );
      // Nothing is confirmed by email before payment is confirmed.
      assert.equal(notices.length, 0);
      // A mail outage must not fail the payment event; the confirmation is
      // retried independently after its lease expires.
      noticesDown = true;
      assert.equal((await webhook(event)).status, 200);
      assert.equal(notices.length, 0);
      assert.equal(
        (
          await db.query(
            "SELECT confirmation_sent_at FROM orders WHERE id=$1",
            [orderId],
          )
        ).rows[0].confirmation_sent_at,
        null,
      );
      noticesDown = false;
      await db.query(
        "UPDATE orders SET confirmation_retry_at=now() WHERE id=$1",
        [orderId],
      );
      await app.purchaseConfirmations.run();
      assert.equal((await webhook(event)).status, 200);
      assert.equal(
        (await alice.request(`/api/courses/${courseId}`)).status,
        200,
      );
      // The buyer gets one confirmation repeating the accepted statement,
      // however often the event is replayed.
      assert.equal(
        (await webhook({ ...event, id: "evt_paid_again" })).status,
        200,
      );
      assert.equal(notices.length, 1);
      assert.equal(notices[0].email, "alice@example.test");
      for (const expected of [
        "Private paid fixture",
        orderId,
        "£25.00",
        "Your 14-day right to cancel ends once access is provided",
      ])
        assert.ok(notices[0].text.includes(expected), expected);
      assert.ok(
        (
          await db.query(
            "SELECT confirmation_sent_at FROM orders WHERE id=$1",
            [orderId],
          )
        ).rows[0].confirmation_sent_at,
      );
      assert.equal((await bob.request(`/api/courses/${courseId}`)).status, 403);
      assert.equal(
        (
          await webhook({
            id: "evt_refund",
            type: "charge.refunded",
            data: { object: { refunded: true, payment_intent: "pi_fixture" } },
          })
        ).status,
        200,
      );
      assert.equal(
        (await alice.request(`/api/courses/${courseId}`)).status,
        403,
      );
      await webhook({ ...event, id: "evt_late_paid" });
      assert.equal(
        (await alice.request(`/api/courses/${courseId}`)).status,
        403,
      );
    },
  );
  await t.test(
    "out-of-order refunds prevent a later paid event from opening access",
    async () => {
      const checkout = await alice.request("/api/checkout", "POST", {
        consent: true,
        courseId,
      });
      assert.equal(checkout.status, 200);
      const order = (
        await db.query("SELECT * FROM orders WHERE status='pending'")
      ).rows[0];
      await webhook({
        id: "evt_early_refund",
        type: "charge.refunded",
        data: { object: { refunded: true, payment_intent: "pi_early_refund" } },
      });
      const paid = await webhook({
        id: "evt_paid_after_refund",
        type: "checkout.session.completed",
        data: {
          object: {
            id: order.session_id,
            metadata: { orderId: order.id },
            mode: "payment",
            client_reference_id: order.id,
            livemode: false,
            payment_status: "paid",
            amount_total: 2500,
            currency: "gbp",
            payment_intent: "pi_early_refund",
          },
        },
      });
      assert.equal(paid.status, 200);
      assert.equal(
        (await alice.request(`/api/courses/${courseId}`)).status,
        403,
      );
      assert.equal(
        (await db.query("SELECT status FROM orders WHERE id=$1", [order.id]))
          .rows[0].status,
        "refunded",
      );
    },
  );
  await t.test(
    "provider errors never expose raw payment-provider details",
    async () => {
      const original = stripe.checkout.sessions.create;
      stripe.checkout.sessions.create = async () => {
        const error = new Error("sensitive-provider-detail");
        error.type = "StripeAuthenticationError";
        error.statusCode = 401;
        throw error;
      };
      try {
        const response = await alice.request("/api/checkout", "POST", {
          consent: true,
          courseId,
        });
        assert.equal(response.status, 503);
        assert.ok(
          !JSON.stringify(response.data).includes("sensitive-provider-detail"),
        );
      } finally {
        stripe.checkout.sessions.create = original;
      }
    },
  );
  await t.test(
    "progress reset is scoped to the owner, preserves other records and blocks stale video completion",
    async () => {
      const endpoint = "/api/progress/reset";
      assert.equal(
        (await anon.request(endpoint, "POST", { scope: "all", confirm: true }))
          .status,
        401,
      );
      assert.equal(
        (
          await alice.request(endpoint, "POST", {
            scope: "all",
            confirm: false,
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await alice.request(endpoint, "POST", {
            scope: "all",
            confirm: true,
            userId: "somebody-else",
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await alice.request(
            endpoint,
            "POST",
            { scope: "all", confirm: true },
            { "x-csrf-token": "forged" },
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await bob.request(endpoint, "POST", {
            scope: "course",
            courseId: "intermediate",
            confirm: true,
          })
        ).status,
        403,
      );
      await alice.request("/api/courses/intermediate/enrol", "POST", {});
      await bob.request("/api/courses/beginner/enrol", "POST", {});
      await alice.request("/api/lessons/beginner-1/progress", "PUT", {
        completed: true,
      });
      await alice.request("/api/lessons/intermediate-1/progress", "PUT", {
        completed: true,
      });
      await bob.request("/api/lessons/beginner-1/progress", "PUT", {
        completed: true,
      });
      const snapshot = async () =>
        (
          await db.query(`SELECT
      (SELECT count(*)::int FROM enrolments) AS enrolments,
      (SELECT count(*)::int FROM orders) AS orders,
      (SELECT count(*)::int FROM workouts) AS workouts,
      (SELECT count(*)::int FROM skills) AS skills,
      (SELECT count(*)::int FROM checkins) AS checkins`)
        ).rows[0];
      const before = await snapshot();
      const video = (
        await db.query("SELECT id FROM media WHERE mime='video/mp4' LIMIT 1")
      ).rows[0];
      const playback = await alice.request(
        `/api/media/${video.id}/playback`,
        "POST",
        {},
      );
      assert.equal(playback.status, 200);
      const scoped = await alice.request(endpoint, "POST", {
        scope: "course",
        courseId: "beginner",
        confirm: true,
      });
      assert.equal(scoped.status, 200);
      assert.equal(scoped.data.progressRevision, 1);
      assert.equal((await alice.request(playback.data.url)).status, 403);
      const course = (await alice.request("/api/courses/beginner")).data;
      assert.equal(course.progressRevision, 1);
      assert.equal(
        course.lessons.some((l) => l.completed),
        false,
      );
      assert.equal(
        (await alice.request("/api/courses/intermediate")).data.lessons[0]
          .completed,
        true,
      );
      assert.equal(
        (await bob.request("/api/courses/beginner")).data.lessons[0].completed,
        true,
      );
      assert.equal(
        (
          await alice.request("/api/lessons/beginner-1/progress", "PUT", {
            completed: true,
            progressRevision: 0,
          })
        ).status,
        412,
      );
      assert.equal(
        (
          await alice.request("/api/lessons/beginner-1/progress", "PUT", {
            completed: true,
            progressRevision: 1,
          })
        ).status,
        200,
      );
      const all = await alice.request(endpoint, "POST", {
        scope: "all",
        confirm: true,
      });
      assert.equal(all.status, 200);
      assert.equal(all.data.progressRevision, 2);
      assert.equal(
        (await alice.request("/api/dashboard")).data.courses.some(
          (c) => c.completed !== 0,
        ),
        false,
      );
      assert.equal(
        (await bob.request("/api/courses/beginner")).data.lessons[0].completed,
        true,
      );
      assert.equal(
        (
          await alice.request("/api/lessons/beginner-1/progress", "PUT", {
            completed: true,
            progressRevision: 1,
          })
        ).status,
        412,
      );
      assert.deepEqual(await snapshot(), before);
      assert.equal(
        (await alice.request(endpoint, "POST", { scope: "all", confirm: true }))
          .status,
        200,
      );
      assert.equal(
        (await alice.request("/api/courses/beginner")).data.lessons.some(
          (l) => l.completed,
        ),
        false,
      );
    },
  );
  await t.test(
    "password reset revokes all sessions and cannot be replayed",
    async () => {
      await anon.request("/api/auth/forgot", "POST", {
        email: "alice@example.test",
      });
      const reset = outbox.find(
        (m) => m.email === "alice@example.test" && m.purpose === "reset",
      );
      const value = new URL(reset.url).searchParams.get("token");
      assert.equal(
        (
          await anon.request("/api/auth/reset", "POST", {
            token: value,
            password: "New sample password!",
          })
        ).status,
        200,
      );
      assert.equal((await alice.request("/api/dashboard")).status, 401);
      assert.equal(
        (
          await anon.request("/api/auth/reset", "POST", {
            token: value,
            password: "New sample password!",
          })
        ).status,
        400,
      );
    },
  );
});
