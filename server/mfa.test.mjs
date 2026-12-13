import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { TOTP } from "otpauth";
import { buildApp } from "./app.mjs";
import { openTestDatabase } from "./test-support/database.mjs";
import { digest, passwordHash } from "./security.mjs";
import { mfaKey, encryptMfa, decryptMfa } from "./mfa.mjs";

const password = "Coach security fixture password!";
async function fixture(t) {
  const db = await openTestDatabase();
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: true,
    coachMfaRequired: true,
    coachMfaKey: randomBytes(32).toString("base64"),
    mediaDirectory: "/tmp/mfa-unused-media",
  };
  const emails = [];
  const app = await buildApp({
    db,
    config,
    sendMail: async (...args) => emails.push(args),
  });
  t.after(async () => {
    await app.close();
    await db.close();
  });
  const id = randomUUID(),
    email = `${id}@example.invalid`;
  await db.query(
    "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,'Coach',$3,'coach',true)",
    [id, email, await passwordHash(password)],
  );
  let ip = 0;
  function client() {
    return {
      cookie: "",
      csrf: "",
      async request(url, method = "GET", payload, extra = {}) {
        const response = await app.inject({
          url,
          method,
          remoteAddress: `127.1.0.${(++ip % 250) + 1}`,
          headers: {
            origin: config.origin,
            cookie: this.cookie,
            "x-csrf-token": this.csrf,
            ...extra,
          },
          ...(payload === undefined ? {} : { payload }),
        });
        const data = response.json();
        if (response.cookies[0])
          this.cookie = `${response.cookies[0].name}=${response.cookies[0].value}`;
        if (data.csrf) this.csrf = data.csrf;
        return { status: response.statusCode, data, response };
      },
    };
  }
  async function login(value = password) {
    const who = client();
    const result = await who.request("/api/auth/login", "POST", {
      email,
      password: value,
    });
    assert.equal(result.status, 200);
    return { who, result };
  }
  const code = (secret, steps = 0) =>
    new TOTP({ secret }).generate({ timestamp: Date.now() + steps * 30000 });
  async function enrol() {
    const { who } = await login();
    const setup = await who.request("/api/auth/mfa/setup", "POST", {
      password,
    });
    assert.equal(setup.status, 200);
    // Kept so replay checks reuse this exact code. Regenerating it from the
    // clock could cross a 30-second step and produce a fresh, valid code.
    const confirmCode = code(setup.data.secret);
    const confirmed = await who.request("/api/auth/mfa/confirm", "POST", {
      code: confirmCode,
    });
    assert.equal(confirmed.status, 200);
    return { who, setup, confirmed, confirmCode };
  }
  return { db, config, app, emails, id, email, client, login, enrol, code };
}

for (const action of ["confirm", "verify"]) {
  for (const legacy of [false, true]) {
    test(`sign-out invalidates the session rotated by concurrent MFA ${action}${legacy ? " from a legacy session" : ""}`, async (t) => {
      const f = await fixture(t);
      let releaseLogout, signalLogout;
      const logoutGate = new Promise((resolve) => {
        releaseLogout = resolve;
      });
      const logoutStarted = new Promise((resolve) => {
        signalLogout = resolve;
      });
      f.app.addHook("preHandler", async (request) => {
        if (request.routeOptions.url === "/api/auth/logout") {
          signalLogout();
          await logoutGate;
        }
      });
      let who, factor, independentSession;
      if (action === "confirm") {
        who = (await f.login()).who;
        const setup = await who.request("/api/auth/mfa/setup", "POST", {
          password,
        });
        factor = { code: f.code(setup.data.secret) };
      } else {
        const enrolled = await f.enrol();
        independentSession = enrolled.who;
        who = (await f.login()).who;
        factor = { code: enrolled.confirmed.data.recoveryCodes[0] };
      }
      if (legacy)
        await f.db.query(
          "UPDATE sessions SET family_id=NULL WHERE token_hash=$1",
          [digest(who.cookie.split("=")[1])],
        );
      const signOutClient = { ...who };
      const signingOut = signOutClient.request("/api/auth/logout", "POST", {});
      try {
        await logoutStarted;
        const completed = await who.request(
          `/api/auth/mfa/${action}`,
          "POST",
          factor,
        );
        assert.equal(completed.status, 200);
      } finally {
        releaseLogout();
      }
      assert.equal((await signingOut).status, 200);
      assert.equal(
        (await who.request("/api/admin")).status,
        401,
        "A completed sign-out must revoke its MFA successor session",
      );
      if (independentSession)
        assert.equal(
          (await independentSession.request("/api/admin")).status,
          200,
          "Signing out one browser must preserve independent sessions",
        );
    });
  }
}

test("sign-out winning a concurrent MFA check refuses rotation without consuming the backup code", async (t) => {
  const f = await fixture(t);
  let releaseFactor, signalFactor;
  const factorGate = new Promise((resolve) => {
    releaseFactor = resolve;
  });
  const factorStarted = new Promise((resolve) => {
    signalFactor = resolve;
  });
  f.app.addHook("preHandler", async (request) => {
    if (request.routeOptions.url === "/api/auth/mfa/verify") {
      signalFactor();
      await factorGate;
    }
  });
  const enrolled = await f.enrol(),
    pending = (await f.login()).who;
  const factor = pending.request("/api/auth/mfa/verify", "POST", {
    code: enrolled.confirmed.data.recoveryCodes[0],
  });
  try {
    await factorStarted;
    assert.equal(
      (await { ...pending }.request("/api/auth/logout", "POST", {})).status,
      200,
    );
  } finally {
    releaseFactor();
  }
  assert.equal((await factor).status, 401);
  const fresh = (await f.login()).who;
  assert.equal(
    (
      await fresh.request("/api/auth/mfa/verify", "POST", {
        code: enrolled.confirmed.data.recoveryCodes[0],
      })
    ).status,
    200,
  );
});

test("coach MFA keys encrypt secrets with authentication and account binding", () => {
  const key = mfaKey(randomBytes(32).toString("base64"));
  for (const value of [
    undefined,
    "",
    "not-a-key",
    randomBytes(16).toString("base64"),
  ])
    assert.throws(() => mfaKey(value));
  const secret = "private authenticator secret",
    encrypted = encryptMfa(secret, key, "coach-a");
  assert.ok(!encrypted.includes(secret));
  assert.equal(decryptMfa(encrypted, key, "coach-a"), secret);
  assert.notEqual(encryptMfa(secret, key, "coach-a"), encrypted);
  assert.throws(() => decryptMfa(encrypted, key, "coach-b"));
  assert.throws(() => decryptMfa(encrypted, randomBytes(32), "coach-a"));
  const tampered = Buffer.from(encrypted, "base64");
  tampered[tampered.length - 1] ^= 1;
  assert.throws(() => decryptMfa(tampered.toString("base64"), key, "coach-a"));
});

test("MFA gates every coach data path, binds setup to a session and rotates cookies on confirmation", async (t) => {
  const f = await fixture(t),
    { who, result } = await f.login();
  assert.deepEqual(result.data.user.mfa, {
    required: true,
    enabled: false,
    verified: false,
  });
  for (const path of [
    "/api/admin",
    "/api/dashboard",
    "/api/courses",
    "/api/media/private-object",
    "/api/courses/private-course",
  ])
    assert.equal((await who.request(path)).status, 403, path);
  assert.equal(
    (await who.request("/api/admin/courses", "POST", {})).status,
    403,
  );
  assert.equal(
    (await who.request("/api/profile", "PATCH", { name: "Changed" })).status,
    403,
  );
  assert.equal(
    (
      await who.request(
        "/api/auth/mfa/setup",
        "POST",
        { password },
        { "x-csrf-token": "wrong" },
      )
    ).status,
    403,
  );
  assert.equal(
    (await f.client().request("/api/auth/mfa/setup", "POST", { password }))
      .status,
    401,
  );
  await f.db.query("UPDATE users SET verified=false WHERE id=$1", [f.id]);
  assert.equal(
    (await who.request("/api/auth/mfa/setup", "POST", { password })).status,
    403,
  );
  await f.db.query("UPDATE users SET verified=true WHERE id=$1", [f.id]);
  const wrongPassword = await who.request("/api/auth/mfa/setup", "POST", {
    password: "wrong password value",
  });
  assert.equal(wrongPassword.status, 400);
  assert.match(wrongPassword.data.error, /password.*incorrect/i);
  const setup = await who.request("/api/auth/mfa/setup", "POST", { password });
  assert.equal(setup.status, 200);
  const row = (
    await f.db.query("SELECT * FROM coach_mfa WHERE user_id=$1", [f.id])
  ).rows[0];
  assert.ok(row.pending_ciphertext);
  assert.ok(!JSON.stringify(row).includes(setup.data.secret));
  const other = (await f.login()).who;
  assert.equal(
    (
      await other.request("/api/auth/mfa/confirm", "POST", {
        code: f.code(setup.data.secret),
      })
    ).status,
    400,
  );
  const oldCookie = who.cookie;
  const confirmed = await who.request("/api/auth/mfa/confirm", "POST", {
    code: f.code(setup.data.secret),
  });
  assert.equal(confirmed.status, 200);
  assert.notEqual(who.cookie, oldCookie);
  assert.deepEqual(confirmed.data.user.mfa, {
    required: true,
    enabled: true,
    verified: true,
  });
  assert.equal(confirmed.data.recoveryCodes.length, 10);
  assert.equal(new Set(confirmed.data.recoveryCodes).size, 10);
  assert.equal((await who.request("/api/admin")).status, 200);
  assert.equal((await other.request("/api/admin")).status, 401);
  const state = (
    await f.db.query("SELECT * FROM coach_mfa WHERE user_id=$1", [f.id])
  ).rows[0];
  assert.equal(state.pending_ciphertext, null);
  assert.ok(state.secret_ciphertext);
  assert.equal(state.recovery_hashes.length, 10);
  assert.ok(!JSON.stringify(state).includes(confirmed.data.recoveryCodes[0]));
  const publicSession = await who.request("/api/session");
  for (const privateValue of [
    setup.data.secret,
    state.secret_ciphertext,
    state.recovery_hashes[0],
  ])
    assert.ok(!JSON.stringify(publicSession.data).includes(privateValue));
  const profile = await who.request("/api/profile", "PATCH", { name: "Josh" });
  assert.equal(profile.data.user.mfa.verified, true);
});

test("TOTP replay and concurrent backup-code reuse fail; password reset preserves MFA", async (t) => {
  const f = await fixture(t),
    { who, setup, confirmed, confirmCode } = await f.enrol();
  const a = (await f.login()).who,
    b = (await f.login()).who;
  assert.equal(
    (
      await a.request("/api/auth/mfa/verify", "POST", {
        code: confirmCode,
      })
    ).status,
    400,
  );
  const shared = confirmed.data.recoveryCodes[0];
  const results = await Promise.all(
    [a, b].map((client) =>
      client.request("/api/auth/mfa/verify", "POST", { code: shared }),
    ),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
  const c = (await f.login()).who;
  assert.equal(
    (await c.request("/api/auth/mfa/verify", "POST", { code: shared })).status,
    400,
  );
  const next = f.code(setup.data.secret, 1);
  assert.equal(
    (await c.request("/api/auth/mfa/verify", "POST", { code: next })).status,
    200,
  );
  const d = (await f.login()).who;
  assert.equal(
    (await d.request("/api/auth/mfa/verify", "POST", { code: next })).status,
    400,
  );
  const forgot = await f
    .client()
    .request("/api/auth/forgot", "POST", { email: f.email });
  assert.equal(forgot.status, 200);
  const resetToken = new URL(forgot.data.devLink).searchParams.get("token"),
    newPassword = "A new private coach password!";
  assert.equal(
    (
      await f.client().request("/api/auth/reset", "POST", {
        token: resetToken,
        password: newPassword,
      })
    ).status,
    200,
  );
  assert.equal((await who.request("/api/admin")).status, 401);
  const reset = await f.login(newPassword);
  assert.deepEqual(reset.result.data.user.mfa, {
    required: true,
    enabled: true,
    verified: false,
  });
  assert.equal((await reset.who.request("/api/admin")).status, 403);
  assert.equal(
    (
      await reset.who.request("/api/auth/mfa/setup", "POST", {
        password: newPassword,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await reset.who.request("/api/auth/mfa/verify", "POST", {
        code: confirmed.data.recoveryCodes[1],
      })
    ).status,
    200,
  );
});

test("expired setup and challenges cannot activate MFA", async (t) => {
  const f = await fixture(t),
    { who } = await f.login();
  let setup = await who.request("/api/auth/mfa/setup", "POST", { password });
  await f.db.query(
    "UPDATE coach_mfa SET pending_until=now()-interval '1 second' WHERE user_id=$1",
    [f.id],
  );
  assert.equal(
    (
      await who.request("/api/auth/mfa/confirm", "POST", {
        code: f.code(setup.data.secret),
      })
    ).status,
    400,
  );
  setup = await who.request("/api/auth/mfa/setup", "POST", { password });
  await f.db.query(
    "UPDATE sessions SET mfa_challenge_until=now()-interval '1 second' WHERE user_id=$1",
    [f.id],
  );
  assert.equal(
    (
      await who.request("/api/auth/mfa/confirm", "POST", {
        code: f.code(setup.data.secret),
      })
    ).status,
    401,
  );
});

test("six failures persist an account lockout across sessions", async (t) => {
  const f = await fixture(t);
  const fresh = (await f.login()).who;
  for (let i = 0; i < 6; i++)
    assert.equal(
      (
        await fresh.request("/api/auth/mfa/setup", "POST", {
          password: "wrong private password",
        })
      ).status,
      400,
    );
  const locked = (
    await f.db.query("SELECT locked_until FROM coach_mfa WHERE user_id=$1", [
      f.id,
    ])
  ).rows[0];
  assert.ok(new Date(locked.locked_until) > new Date());
  assert.equal(
    (await fresh.request("/api/auth/mfa/setup", "POST", { password })).status,
    429,
  );
  const another = (await f.login()).who;
  assert.equal(
    (await another.request("/api/auth/mfa/setup", "POST", { password })).status,
    429,
  );
  await f.db.query(
    "UPDATE coach_mfa SET locked_until=now()-interval '1 second' WHERE user_id=$1",
    [f.id],
  );
  assert.equal(
    (await another.request("/api/auth/mfa/setup", "POST", { password })).status,
    200,
  );
});

test("replacement backup codes need password plus a fresh factor and invalidate the old set", async (t) => {
  const f = await fixture(t),
    { who, confirmed } = await f.enrol();
  const old = confirmed.data.recoveryCodes;
  const pending = (await f.login()).who;
  assert.equal(
    (
      await pending.request("/api/auth/mfa/recovery-codes", "POST", {
        password,
        code: old[0],
      })
    ).status,
    403,
  );
  const wrongPassword = await who.request(
    "/api/auth/mfa/recovery-codes",
    "POST",
    {
      password: "wrong password value",
      code: old[0],
    },
  );
  assert.equal(wrongPassword.status, 400);
  assert.match(wrongPassword.data.error, /password.*incorrect/i);
  const replacement = await who.request(
    "/api/auth/mfa/recovery-codes",
    "POST",
    { password, code: old[0] },
  );
  assert.equal(replacement.status, 200);
  assert.equal(replacement.data.recoveryCodes.length, 10);
  assert.equal(
    (await pending.request("/api/auth/mfa/verify", "POST", { code: old[1] }))
      .status,
    400,
  );
  assert.equal(
    (
      await pending.request("/api/auth/mfa/verify", "POST", {
        code: replacement.data.recoveryCodes[0],
      })
    ).status,
    200,
  );
  assert.equal(
    (await who.request("/api/auth/mfa/setup", "POST", { password })).status,
    409,
  );
});

test("students keep normal access and cannot provision coach factors", async (t) => {
  const f = await fixture(t),
    student = f.client();
  const result = await student.request("/api/auth/register", "POST", {
    email: "student@example.invalid",
    password,
    name: "Student",
  });
  assert.equal(result.status, 200);
  assert.equal(result.data.user.role, "student");
  assert.equal(result.data.user.mfa, undefined);
  assert.equal((await student.request("/api/dashboard")).status, 200);
  assert.equal(
    (await student.request("/api/auth/mfa/setup", "POST", { password })).status,
    403,
  );
  assert.equal((await student.request("/api/admin")).status, 403);
});

test("password reset racing a factor challenge revokes its sessions and never removes MFA", async (t) => {
  const f = await fixture(t),
    { confirmed } = await f.enrol();
  const pending = (await f.login()).who;
  const forgot = await f
    .client()
    .request("/api/auth/forgot", "POST", { email: f.email });
  const resetToken = new URL(forgot.data.devLink).searchParams.get("token"),
    newPassword = "Race recovery password for fixture!";
  const [factor, reset] = await Promise.all([
    pending.request("/api/auth/mfa/verify", "POST", {
      code: confirmed.data.recoveryCodes[0],
    }),
    f.client().request("/api/auth/reset", "POST", {
      token: resetToken,
      password: newPassword,
    }),
  ]);
  assert.ok([200, 401].includes(factor.status));
  assert.equal(reset.status, 200);
  assert.equal((await pending.request("/api/admin")).status, 401);
  // Even a non-production configuration cannot silently bypass an enrolled factor.
  f.config.coachMfaRequired = false;
  const fresh = await f.login(newPassword);
  assert.deepEqual(fresh.result.data.user.mfa, {
    required: true,
    enabled: true,
    verified: false,
  });
  assert.equal((await fresh.who.request("/api/admin")).status, 403);
});

test("MFA route limits follow the account across IPs and sessions", async (t) => {
  const f = await fixture(t);
  const a = (await f.login()).who,
    b = (await f.login()).who;
  for (let i = 0; i < 11; i++) {
    const response = await f.app.inject({
      url: "/api/auth/mfa/verify",
      method: "POST",
      headers: { origin: f.config.origin },
      remoteAddress: "192.0.2.5",
      payload: { code: "" },
    });
    assert.equal(response.statusCode, i < 10 ? 401 : 429);
  }
  // The fixture varies the client IP on every request. Malformed codes are
  // rejected before the separate persistent failed-factor counter.
  for (let i = 0; i < 11; i++) {
    const result = await (i % 2 ? a : b).request(
      "/api/auth/mfa/verify",
      "POST",
      { code: "" },
    );
    assert.equal(result.status, i < 10 ? 400 : 429);
    if (i === 10) assert.ok(Number(result.response.headers["retry-after"]) > 0);
  }
});
