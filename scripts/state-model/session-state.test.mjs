import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import {
  CREDENTIAL_ROUTES,
  MFA_CHALLENGE_MS,
  SESSION_ENDED_KEY,
  SESSION_LIFETIME_MS,
  advanceTime,
  authenticate,
  broadcastMessage,
  completeUnauthorized,
  createClientState,
  createSessionWorld,
  deleteAccount,
  failRequest,
  focusRecheck,
  login,
  logout,
  mfaVerify,
  resetPassword,
  signIn,
  signOut,
  startRequest,
  storageEvent,
} from "./session.mjs";

const SEED = 18102;
const NUM_RUNS = 100;

function runProperty(name, property) {
  console.log(
    `PROPERTY session-state ${name} seed=${SEED} numRuns=${NUM_RUNS}`,
  );
  fc.assert(property, { seed: SEED, numRuns: NUM_RUNS });
}

const userArb = fc.constantFrom("u1", "u2");
const browserArb = fc.constantFrom("A", "B", "C");
const serverActionArb = fc.oneof(
  fc.record({
    type: fc.constant("login"),
    browser: browserArb,
    userId: userArb,
    badPassword: fc.boolean(),
  }),
  fc.record({ type: fc.constant("logout"), browser: browserArb }),
  fc.record({ type: fc.constant("mfaVerify"), browser: browserArb }),
  fc.record({ type: fc.constant("reset"), userId: userArb }),
  fc.record({ type: fc.constant("delete"), userId: userArb }),
  fc.record({
    type: fc.constant("advance"),
    ms: fc.integer({ min: 0, max: 8 * 86400000 }),
  }),
  fc.record({
    type: fc.constant("csrfFailure"),
    browser: browserArb,
    kind: fc.constantFrom("origin", "csrf"),
  }),
  fc.record({
    type: fc.constant("safeRequest"),
    browser: browserArb,
    kind: fc.constantFrom("get", "validPost"),
  }),
);

function runServerAction(world, revoked, action) {
  if (action.type === "login") {
    const previousToken = world.browsers[action.browser]?.token;
    const result = login(
      world,
      action.browser,
      action.userId,
      action.badPassword ? "wrong-password-123" : undefined,
    );
    if (!result.ok) {
      assert.equal(result.status, 401);
      assert.deepEqual(result.world, world);
      return result.world;
    }
    assert.equal(result.status, 200);
    if (previousToken) {
      revoked.add(previousToken);
      assert.equal(authenticate(result.world, previousToken), null);
    }
    const auth = authenticate(result.world, result.token);
    assert.ok(auth);
    assert.equal(auth.user.id, action.userId);
    assert.equal(result.session.familyId, result.familyId);
    assert.equal(
      Object.values(world.sessions).some(
        (session) => session.familyId === result.familyId,
      ),
      false,
    );
    return result.world;
  }
  if (action.type === "logout") {
    const tokenBefore = world.browsers[action.browser]?.token;
    const authBefore = authenticate(world, tokenBefore);
    const result = logout(world, action.browser);
    assert.equal(result.ok, Boolean(authBefore));
    if (!result.ok) {
      assert.deepEqual(result.world, world);
      return result.world;
    }
    assert.equal(result.status, 200);
    for (const token of result.revokedTokens) {
      revoked.add(token);
      assert.equal(authenticate(result.world, token), null);
    }
    assert.equal(authenticate(result.world, tokenBefore), null);
    assert.equal(
      Object.values(result.world.sessions).some(
        (session) =>
          session.userId === result.userId &&
          session.familyId === result.familyId,
      ),
      false,
    );
    assert.equal(result.world.browsers[action.browser].token, null);
    for (const other of Object.keys(world.browsers).filter(
      (browser) => browser !== action.browser,
    )) {
      const otherAuth = authenticate(world, world.browsers[other]?.token);
      if (otherAuth && otherAuth.session.familyId !== result.familyId) {
        const after = authenticate(result.world, world.browsers[other].token);
        assert.ok(after);
        assert.equal(after.user.id, otherAuth.user.id);
      }
    }
    return result.world;
  }
  if (action.type === "mfaVerify") {
    const tokenBefore = world.browsers[action.browser]?.token;
    const authBefore = authenticate(world, tokenBefore);
    const result = mfaVerify(world, action.browser);
    if (!result.ok) {
      assert.deepEqual(result.world, world);
      return result.world;
    }
    assert.equal(result.status, 200);
    assert.ok(authBefore);
    assert.equal(authBefore.user.role, "coach");
    assert.equal(result.oldToken, tokenBefore);
    assert.notEqual(result.newToken, tokenBefore);
    assert.equal(result.familyId, authBefore.session.familyId);
    assert.equal(authenticate(result.world, result.oldToken), null);
    revoked.add(result.oldToken);
    const rotated = authenticate(result.world, result.newToken);
    assert.ok(rotated);
    assert.equal(rotated.user.id, authBefore.user.id);
    assert.equal(rotated.session.familyId, authBefore.session.familyId);
    assert.equal(rotated.session.mfaVerified, true);
    assert.equal(result.world.browsers[action.browser].token, result.newToken);
    return result.world;
  }
  if (action.type === "reset" || action.type === "delete") {
    const tokensBefore = Object.entries(world.sessions)
      .filter(([, session]) => session.userId === action.userId)
      .map(([token]) => token);
    const otherSessions = Object.entries(world.sessions).filter(
      ([, session]) => session.userId !== action.userId,
    );
    const result =
      action.type === "reset"
        ? resetPassword(world, action.userId)
        : deleteAccount(world, action.userId);
    assert.equal(result.ok, Boolean(world.users[action.userId]));
    if (!result.ok) {
      assert.deepEqual(result.world, world);
      return result.world;
    }
    assert.equal(
      Object.values(result.world.sessions).some(
        (session) => session.userId === action.userId,
      ),
      false,
    );
    for (const token of tokensBefore) {
      revoked.add(token);
      assert.equal(authenticate(result.world, token), null);
    }
    for (const [token, session] of otherSessions) {
      if (session.expiresAt <= result.world.now) continue;
      const auth = authenticate(result.world, token);
      assert.ok(auth);
      assert.equal(auth.user.id, session.userId);
    }
    if (action.type === "delete")
      assert.equal(result.world.users[action.userId], undefined);
    else
      assert.equal(result.world.users[action.userId].password, "new-password");
    return result.world;
  }
  if (action.type === "advance") {
    const result = advanceTime(world, action.ms);
    for (const [token, session] of Object.entries(world.sessions))
      if (session.expiresAt <= result.now) {
        assert.equal(authenticate(result, token), null);
        revoked.add(token);
      }
    return result;
  }
  if (action.type === "csrfFailure") {
    const snapshot = structuredClone(world);
    if (action.kind === "origin") {
      const result = failRequest(world, {
        browser: action.browser,
        method: "POST",
        originOk: false,
        csrfOk: true,
      });
      assert.equal(result.ok, false);
      assert.equal(result.status, 403);
      assert.equal(result.error, "origin");
      assert.equal(result.world, world);
      assert.deepEqual(world, snapshot);
      return result.world;
    }
    const auth = authenticate(world, world.browsers[action.browser]?.token);
    const result = failRequest(world, {
      browser: action.browser,
      method: "POST",
      originOk: true,
      csrfOk: false,
    });
    if (auth) {
      assert.equal(result.ok, false);
      assert.equal(result.status, 403);
      assert.equal(result.error, "csrf");
    } else assert.equal(result.ok, true);
    assert.equal(result.world, world);
    assert.deepEqual(world, snapshot);
    return result.world;
  }
  const snapshot = structuredClone(world);
  const result = failRequest(world, {
    browser: action.browser,
    method: action.kind === "get" ? "GET" : "POST",
    originOk: action.kind === "get" ? false : true,
    csrfOk: action.kind === "get" ? false : true,
  });
  assert.equal(result.ok, true);
  assert.equal(result.world, world);
  assert.deepEqual(world, snapshot);
  return result.world;
}

function assertServerWorld(world, revoked) {
  for (const token of revoked) assert.equal(authenticate(world, token), null);
  for (const [token, session] of Object.entries(world.sessions)) {
    if (session.expiresAt <= world.now) {
      assert.equal(authenticate(world, token), null);
      continue;
    }
    const auth = authenticate(world, token);
    assert.ok(auth);
    assert.equal(auth.user.id, session.userId);
    assert.equal(auth.session.token, token);
  }
}

test("session state properties: random server action sequences keep token and family invariants", () => {
  runProperty(
    "server-random-actions",
    fc.property(
      fc.array(serverActionArb, { minLength: 1, maxLength: 30 }),
      (actions) => {
        let world = createSessionWorld();
        const revoked = new Set();
        for (const action of actions) {
          world = runServerAction(world, revoked, action);
          assertServerWorld(world, revoked);
        }
      },
    ),
  );
});

test("session state properties: logout revokes the family but not another browser; MFA rotation preserves family and invalidates the old token", () => {
  runProperty(
    "logout-and-mfa-rotation",
    fc.property(
      fc.boolean(),
      fc.boolean(),
      fc.integer({ min: 0, max: MFA_CHALLENGE_MS - 1 }),
      fc.integer({ min: 0, max: 6 * 86400000 }),
      (sameUser, rotate, rotateDelay, logoutDelay) => {
        let world = createSessionWorld();
        const first = login(world, "A", "u2");
        assert.equal(first.ok, true);
        world = advanceTime(first.world, rotateDelay);
        let currentA = first.token;
        if (rotate) {
          const rotated = mfaVerify(world, "A");
          assert.equal(rotated.ok, true);
          assert.equal(rotated.familyId, first.familyId);
          assert.equal(rotated.oldToken, first.token);
          assert.notEqual(rotated.newToken, rotated.oldToken);
          assert.equal(authenticate(rotated.world, rotated.oldToken), null);
          const auth = authenticate(rotated.world, rotated.newToken);
          assert.ok(auth);
          assert.equal(auth.user.id, "u2");
          assert.equal(auth.session.familyId, first.familyId);
          world = rotated.world;
          currentA = rotated.newToken;
        }
        const second = login(world, "B", sameUser ? "u2" : "u1");
        assert.equal(second.ok, true);
        world = advanceTime(second.world, logoutDelay);
        assert.ok(authenticate(world, currentA));
        const out = logout(world, "A");
        assert.equal(out.ok, true);
        assert.equal(out.familyId, first.familyId);
        assert.equal(authenticate(out.world, currentA), null);
        assert.equal(out.world.browsers.A.token, null);
        const other = authenticate(out.world, second.token);
        assert.ok(other);
        assert.equal(other.user.id, sameUser ? "u2" : "u1");
        assert.equal(other.session.familyId, second.familyId);
      },
    ),
  );
  runProperty(
    "mfa-challenge-expiry",
    fc.property(fc.boolean(), (expiredChallenge) => {
      let world = createSessionWorld();
      const first = login(world, "A", "u2");
      assert.equal(first.ok, true);
      world = first.world;
      if (expiredChallenge) {
        world = advanceTime(world, MFA_CHALLENGE_MS);
        assert.ok(authenticate(world, first.token));
        const refused = mfaVerify(world, "A");
        assert.equal(refused.ok, false);
        assert.equal(refused.status, 401);
        assert.deepEqual(refused.world, world);
        assert.ok(authenticate(refused.world, first.token));
        return;
      }
      const rotated = mfaVerify(world, "A");
      assert.equal(rotated.ok, true);
      assert.equal(rotated.familyId, first.familyId);
      assert.equal(authenticate(rotated.world, first.token), null);
      assert.ok(authenticate(rotated.world, rotated.newToken));
    }),
  );
});

test("session state properties: password reset and account deletion revoke all sessions", () => {
  runProperty(
    "reset-and-delete",
    fc.property(
      fc.constantFrom("reset", "delete"),
      fc.integer({ min: 0, max: 6 * 86400000 }),
      (kind, elapsed) => {
        let world = createSessionWorld();
        const a = login(world, "A", "u1");
        world = a.world;
        const b = login(world, "B", "u1");
        world = b.world;
        const c = login(world, "C", "u2");
        world = c.world;
        world = advanceTime(world, elapsed);
        const result =
          kind === "reset"
            ? resetPassword(world, "u1")
            : deleteAccount(world, "u1");
        assert.equal(result.ok, true);
        assert.equal(
          Object.values(result.world.sessions).some(
            (session) => session.userId === "u1",
          ),
          false,
        );
        assert.equal(authenticate(result.world, a.token), null);
        assert.equal(authenticate(result.world, b.token), null);
        assert.equal(authenticate(result.world, a.token), null);
        const other = authenticate(result.world, c.token);
        assert.ok(other);
        assert.equal(other.user.id, "u2");
        assert.equal(other.session.familyId, c.familyId);
        if (kind === "delete") {
          assert.equal(result.world.users.u1, undefined);
          assert.equal(login(result.world, "A", "u1").ok, false);
        } else {
          assert.equal(result.world.users.u1.password, "new-password");
          assert.equal(login(result.world, "A", "u1", "password-u1").ok, false);
          assert.equal(login(result.world, "A", "u1", "new-password").ok, true);
        }
      },
    ),
  );
});

test("session state properties: expired or revoked tokens never authenticate", () => {
  runProperty(
    "expired-revoked-never-authenticate",
    fc.property(
      fc.integer({
        min: SESSION_LIFETIME_MS,
        max: SESSION_LIFETIME_MS * 2,
      }),
      fc.integer({ min: 0, max: MFA_CHALLENGE_MS - 1 }),
      (elapsed, rotateDelay) => {
        const world = createSessionWorld();
        const a = login(world, "A", "u1");
        const b = login(a.world, "B", "u1");
        const rotatedWorld = advanceTime(b.world, rotateDelay);
        const out = logout(rotatedWorld, "A");
        assert.equal(out.ok, true);
        assert.equal(authenticate(out.world, a.token), null);
        assert.ok(authenticate(out.world, b.token));
        const expired = advanceTime(out.world, elapsed);
        assert.equal(authenticate(expired, b.token), null);
        assert.equal(authenticate(expired, a.token), null);
        const fresh = login(expired, "A", "u1");
        assert.equal(fresh.ok, true);
        assert.ok(authenticate(fresh.world, fresh.token));
        assert.equal(authenticate(fresh.world, a.token), null);
        assert.equal(authenticate(fresh.world, b.token), null);
      },
    ),
  );
});

test("session state properties: CSRF and origin failure change nothing", () => {
  runProperty(
    "csrf-origin-failure-no-change",
    fc.property(fc.boolean(), (validSession) => {
      let world = createSessionWorld();
      let token = null;
      if (validSession) {
        const logged = login(world, "A", "u1");
        world = logged.world;
        token = logged.token;
      }
      const snapshot = structuredClone(world);
      const origin = failRequest(world, {
        browser: "A",
        method: "POST",
        originOk: false,
        csrfOk: true,
      });
      assert.equal(origin.ok, false);
      assert.equal(origin.status, 403);
      assert.equal(origin.error, "origin");
      assert.equal(origin.world, world);
      assert.deepEqual(world, snapshot);
      const csrf = failRequest(world, {
        browser: "A",
        method: "POST",
        originOk: true,
        csrfOk: false,
      });
      if (validSession) {
        assert.equal(csrf.ok, false);
        assert.equal(csrf.status, 403);
        assert.equal(csrf.error, "csrf");
      } else assert.equal(csrf.ok, true);
      assert.equal(csrf.world, world);
      assert.deepEqual(world, snapshot);
      if (validSession) assert.ok(authenticate(world, token));
      const get = failRequest(world, {
        browser: "A",
        method: "GET",
        originOk: false,
        csrfOk: false,
      });
      assert.equal(get.ok, true);
      assert.equal(get.world, world);
    }),
  );
});

const clientActionArb = fc.oneof(
  fc.record({ type: fc.constant("signIn"), userId: userArb }),
  fc.record({ type: fc.constant("signOut") }),
  fc.record({
    type: fc.constant("startRequest"),
    path: fc.constantFrom(
      "/dashboard",
      "/courses",
      "/auth/login",
      "/auth/reset",
      "/auth/verify",
    ),
  }),
  fc.record({
    type: fc.constant("complete401"),
    pick: fc.integer({ min: 0, max: 20 }),
    passwordIncorrect: fc.boolean(),
  }),
  fc.record({
    type: fc.constant("focusRecheck"),
    pick: fc.integer({ min: 0, max: 20 }),
    serverUserId: fc.constantFrom(null, "u1", "u2"),
    staleRevision: fc.boolean(),
  }),
  fc.record({
    type: fc.constant("storage"),
    key: fc.constantFrom(SESSION_ENDED_KEY, "other-key"),
    hasNewValue: fc.boolean(),
    newValue: fc.constantFrom(null, "", "1", "signed-out"),
  }),
  fc.record({
    type: fc.constant("broadcast"),
    message: fc.constantFrom(
      "null",
      "empty",
      "signed-out",
      "other",
      "wrong-type",
    ),
  }),
);

function applyClientAction(client, requestIds, action) {
  const before = client;
  if (action.type === "signIn") {
    const after = signIn(before, { id: action.userId });
    assert.equal(after.authRevision, before.authRevision + 1);
    assert.equal(after.user.id, action.userId);
    assert.equal(after.csrf, `csrf-${action.userId}-${after.authRevision}`);
    return { client: after, requestIds };
  }
  if (action.type === "signOut") {
    const after = signOut(before);
    assert.equal(after.authRevision, before.authRevision + 1);
    assert.equal(after.user, null);
    assert.equal(after.csrf, null);
    return { client: after, requestIds };
  }
  if (action.type === "startRequest") {
    const result = startRequest(before, action.path);
    assert.equal(result.state.authRevision, before.authRevision);
    assert.equal(
      result.state.requests[result.requestId].revision,
      result.revision,
    );
    assert.equal(result.state.requests[result.requestId].path, action.path);
    requestIds.push(result.requestId);
    return { client: result.state, requestIds };
  }
  if (action.type === "complete401") {
    if (!requestIds.length) return { client: before, requestIds };
    const id = requestIds[action.pick % requestIds.length];
    const request = before.requests[id];
    const message = action.passwordIncorrect
      ? "Email or password is incorrect."
      : "Please sign in to continue.";
    const result = completeUnauthorized(before, id, { message });
    const credential =
      CREDENTIAL_ROUTES.has(request.path) || action.passwordIncorrect;
    const expectedClear =
      !credential &&
      request.revision === before.authRevision &&
      Boolean(before.user);
    assert.equal(result.cleared, expectedClear);
    if (request.revision < before.authRevision)
      assert.equal(result.cleared, false);
    if (expectedClear) {
      assert.equal(result.state.authRevision, before.authRevision + 1);
      assert.equal(result.state.user, null);
      assert.equal(result.state.csrf, null);
    } else {
      assert.deepEqual(result.state, before);
    }
    return { client: result.state, requestIds };
  }
  if (action.type === "focusRecheck") {
    const revision = action.staleRevision
      ? Math.max(0, before.authRevision - 1)
      : before.authRevision;
    const serverUser = action.serverUserId ? { id: action.serverUserId } : null;
    const result = focusRecheck(before, { revision, serverUser });
    let expectedClear = false;
    if (before.user && revision === before.authRevision) {
      if (!serverUser) expectedClear = true;
      else expectedClear = serverUser.id !== before.user.id;
    }
    assert.equal(result.cleared, expectedClear);
    if (expectedClear) {
      assert.equal(result.state.authRevision, before.authRevision + 1);
      assert.equal(result.state.user, null);
      assert.equal(result.state.csrf, null);
    } else {
      assert.deepEqual(result.state, before);
    }
    if (
      before.user &&
      revision === before.authRevision &&
      serverUser &&
      serverUser.id !== before.user.id
    )
      assert.equal(result.mismatch, true);
    return { client: result.state, requestIds };
  }
  if (action.type === "storage") {
    const event = { key: action.key };
    if (action.hasNewValue) event.newValue = action.newValue;
    const result = storageEvent(before, event);
    const expectedClear =
      Boolean(before.user) &&
      action.key === SESSION_ENDED_KEY &&
      action.hasNewValue &&
      action.newValue !== null &&
      action.newValue !== undefined;
    assert.equal(result.cleared, expectedClear);
    if (expectedClear) {
      assert.equal(result.state.authRevision, before.authRevision + 1);
      assert.equal(result.state.user, null);
      assert.equal(result.state.csrf, null);
    } else {
      assert.deepEqual(result.state, before);
    }
    return { client: result.state, requestIds };
  }
  const message =
    action.message === "null"
      ? null
      : action.message === "empty"
        ? {}
        : action.message === "signed-out"
          ? { type: "signed-out" }
          : action.message === "other"
            ? { type: "other" }
            : { type: 123 };
  const result = broadcastMessage(before, message);
  const expectedClear =
    Boolean(before.user) && Boolean(message) && message.type === "signed-out";
  assert.equal(result.cleared, expectedClear);
  if (expectedClear) {
    assert.equal(result.state.authRevision, before.authRevision + 1);
    assert.equal(result.state.user, null);
    assert.equal(result.state.csrf, null);
  } else {
    assert.deepEqual(result.state, before);
  }
  return { client: result.state, requestIds };
}

test("session state properties: random client action sequences preserve revision and clearing rules", () => {
  runProperty(
    "client-random-actions",
    fc.property(
      fc.array(clientActionArb, { minLength: 1, maxLength: 30 }),
      (actions) => {
        let client = createClientState();
        const requestIds = [];
        for (const action of actions) {
          const previousRevision = client.authRevision;
          const result = applyClientAction(client, requestIds, action);
          client = result.client;
          assert.equal(client.authRevision >= previousRevision, true);
          if (!client.user) assert.equal(client.csrf, null);
          for (const request of Object.values(client.requests))
            assert.equal(request.revision <= client.authRevision, true);
        }
      },
    ),
  );
});

test("session state properties: stale 401, focus user-id mismatch, storage removal and BroadcastChannel type guards", () => {
  runProperty(
    "client-targeted-invariants",
    fc.property(fc.array(clientActionArb, { maxLength: 10 }), (prefix) => {
      let client = createClientState();
      const requestIds = [];
      for (const action of prefix) {
        const result = applyClientAction(client, requestIds, action);
        client = result.client;
      }
      const started = startRequest(client, "/dashboard");
      const newerUser = client.user?.id === "u1" ? "u2" : "u1";
      const newerSignIn = signIn(started.state, { id: newerUser });
      assert.equal(newerSignIn.authRevision, client.authRevision + 1);
      const stale401 = completeUnauthorized(newerSignIn, started.requestId);
      assert.equal(stale401.cleared, false);
      assert.deepEqual(stale401.state, newerSignIn);
      assert.equal(stale401.state.user.id, newerUser);
      const sameFocus = focusRecheck(newerSignIn, {
        revision: newerSignIn.authRevision,
        serverUser: { id: newerUser },
      });
      assert.equal(sameFocus.cleared, false);
      assert.deepEqual(sameFocus.state, newerSignIn);
      const otherId = newerUser === "u1" ? "u2" : "u1";
      const mismatchFocus = focusRecheck(newerSignIn, {
        revision: newerSignIn.authRevision,
        serverUser: { id: otherId },
      });
      assert.equal(mismatchFocus.cleared, true);
      assert.equal(mismatchFocus.mismatch, true);
      assert.equal(mismatchFocus.state.user, null);
      const staleFocus = focusRecheck(newerSignIn, {
        revision: Math.max(0, newerSignIn.authRevision - 1),
        serverUser: null,
      });
      assert.equal(staleFocus.cleared, false);
      assert.deepEqual(staleFocus.state, newerSignIn);
      const signedForNotice = signIn(mismatchFocus.state, { id: "u1" });
      for (const event of [
        { key: SESSION_ENDED_KEY, newValue: null },
        { key: "other-key", newValue: "1" },
        { key: SESSION_ENDED_KEY },
      ]) {
        const result = storageEvent(signedForNotice, event);
        assert.equal(result.cleared, false);
        assert.deepEqual(result.state, signedForNotice);
      }
      const storageCleared = storageEvent(signedForNotice, {
        key: SESSION_ENDED_KEY,
        newValue: "1",
      });
      assert.equal(storageCleared.cleared, true);
      assert.equal(storageCleared.state.user, null);
      const signedForBroadcast = signIn(storageCleared.state, { id: "u2" });
      for (const message of [null, {}, { type: "other" }, { type: 123 }]) {
        const result = broadcastMessage(signedForBroadcast, message);
        assert.equal(result.cleared, false);
        assert.deepEqual(result.state, signedForBroadcast);
      }
      const broadcastCleared = broadcastMessage(signedForBroadcast, {
        type: "signed-out",
      });
      assert.equal(broadcastCleared.cleared, true);
      assert.equal(broadcastCleared.state.user, null);
      const signedForCredential = signIn(broadcastCleared.state, {
        id: "u1",
      });
      for (const [path, message] of [
        ["/auth/login", "Email or password is incorrect."],
        ["/auth/reset", "Please sign in to continue."],
      ]) {
        const request = startRequest(signedForCredential, path);
        const result = completeUnauthorized(request.state, request.requestId, {
          message,
        });
        assert.equal(result.cleared, false);
        assert.deepEqual(result.state, request.state);
      }
      const signedForCurrent = signIn(signedForCredential, { id: "u1" });
      const currentRequest = startRequest(signedForCurrent, "/dashboard");
      const current = completeUnauthorized(
        currentRequest.state,
        currentRequest.requestId,
      );
      assert.equal(current.cleared, true);
      assert.equal(current.state.user, null);
      assert.equal(
        current.state.authRevision,
        signedForCurrent.authRevision + 1,
      );
    }),
  );
});
