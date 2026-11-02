import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "./db.mjs";
import { buildApp } from "./app.mjs";
import { passwordHash, token, digest } from "./security.mjs";

async function fixture(t, overrides = {}) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-release-"));
  const db = await openDatabase({ directory: "memory://" });
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: true,
    mediaDirectory: directory,
    ...overrides.config,
  };
  const app = await buildApp({
    db,
    config,
    ...overrides,
    sendMail: async () => {},
  });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  async function client(role = "student") {
    const id = randomUUID(),
      value = token(),
      csrf = token();
    const email = `${id}@example.test`,
      password = "Original sample password!";
    await db.query(
      "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,'Release fixture',$3,$4,true)",
      [id, email, await passwordHash(password), role],
    );
    await db.query(
      "INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')",
      [digest(value), id, csrf],
    );
    return {
      id,
      email,
      password,
      cookie: `jathleteb=${value}`,
      csrf,
      request(url, method = "GET", payload) {
        return app.inject({
          url,
          method,
          headers: {
            origin: config.origin,
            cookie: this.cookie,
            "x-csrf-token": csrf,
          },
          ...(payload === undefined ? {} : { payload }),
        });
      },
    };
  }
  return { app, db, config, client };
}

test("an old-password login paused across reset cannot issue a new session", async (t) => {
  const { app, db, config, client } = await fixture(t),
    user = await client();
  const reset = token();
  await db.query(
    "INSERT INTO account_tokens(token_hash,user_id,purpose,expires_at) VALUES($1,$2,'reset',now()+interval '30 minutes')",
    [digest(reset), user.id],
  );
  const original = db.query;
  let resume, captured;
  const capturedLogin = new Promise((resolve) => {
    captured = resolve;
  });
  const gate = new Promise((resolve) => {
    resume = resolve;
  });
  db.query = async (sql, args) => {
    const result = await original(sql, args);
    if (sql === "SELECT * FROM users WHERE email=$1") {
      captured();
      await gate;
    }
    return result;
  };
  const login = app.inject({
    url: "/api/auth/login",
    method: "POST",
    headers: { origin: config.origin },
    payload: { email: user.email, password: user.password },
  });
  const running = Promise.resolve(login);
  await capturedLogin;
  try {
    const response = await app.inject({
      url: "/api/auth/reset",
      method: "POST",
      headers: { origin: config.origin },
      payload: { token: reset, password: "A new secure sample password!" },
    });
    assert.equal(response.statusCode, 200, response.body);
  } finally {
    resume();
  }
  const response = await running;
  assert.equal(response.statusCode, 401, response.body);
  assert.equal(
    (
      await original(
        "SELECT count(*)::int AS n FROM sessions WHERE user_id=$1",
        [user.id],
      )
    ).rows[0].n,
    0,
  );
  db.query = original;
  const fresh = await app.inject({
    url: "/api/auth/login",
    method: "POST",
    headers: { origin: config.origin },
    payload: { email: user.email, password: "A new secure sample password!" },
  });
  assert.equal(fresh.statusCode, 200, fresh.body);
  const replay = await app.inject({
    url: "/api/auth/reset",
    method: "POST",
    headers: { origin: config.origin },
    payload: { token: reset, password: "Another secure sample password!" },
  });
  assert.equal(replay.statusCode, 400);
});
