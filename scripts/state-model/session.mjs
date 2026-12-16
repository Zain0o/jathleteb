// Pure executable state model for server session families and the client auth
// revision. The production routes and Platform component have their own
// contract/browser tests; this module is the shared specification used by the
// fast-check state-model suites and the Mermaid statechart generator.

export const SESSION_LIFETIME_MS = 7 * 86400 * 1000;
export const MFA_CHALLENGE_MS = 10 * 60 * 1000;
export const SESSION_ENDED_KEY = "jathleteb:session-ended";

export const CREDENTIAL_ROUTES = Object.freeze(
  new Set([
    "/auth/login",
    "/auth/register",
    "/auth/forgot",
    "/auth/verify",
    "/auth/reset",
  ]),
);

export const SERVER_STATES = Object.freeze({
  anonymous: "anonymous",
  active: "active",
  mfaPending: "mfaPending",
  rotated: "rotated",
  revokedFamily: "revokedFamily",
  expired: "expired",
  allRevoked: "allRevoked",
});

export const CLIENT_STATES = Object.freeze({
  signedOut: "signedOut",
  signedIn: "signedIn",
  staleIgnored: "staleIgnored",
  cleared: "cleared",
});

export const SESSION_STATECHARTS = Object.freeze([
  {
    id: "session-server-lifecycle",
    title: "Server session family lifecycle",
    description:
      "Each browser login gets its own family. Logout revokes only that family; MFA rotation keeps the family and invalidates the old token; password reset and deletion revoke every session.",
    states: [
      SERVER_STATES.anonymous,
      SERVER_STATES.active,
      SERVER_STATES.mfaPending,
      SERVER_STATES.rotated,
      SERVER_STATES.revokedFamily,
      SERVER_STATES.expired,
      SERVER_STATES.allRevoked,
      "otherBrowser",
    ],
    transitions: [
      {
        from: "[*]",
        to: SERVER_STATES.anonymous,
        label: "no valid session cookie",
      },
      {
        from: SERVER_STATES.anonymous,
        to: SERVER_STATES.active,
        label: "login browser A creates family",
      },
      {
        from: SERVER_STATES.anonymous,
        to: "otherBrowser",
        label: "login browser B creates another family",
      },
      {
        from: SERVER_STATES.active,
        to: SERVER_STATES.mfaPending,
        label: "coach login starts 10 minute challenge",
      },
      {
        from: SERVER_STATES.mfaPending,
        to: SERVER_STATES.rotated,
        label: "MFA verify rotates token within family",
      },
      {
        from: SERVER_STATES.active,
        to: SERVER_STATES.rotated,
        label: "MFA confirm or verify rotates token within family",
      },
      {
        from: SERVER_STATES.rotated,
        to: SERVER_STATES.active,
        label: "old token invalid new token authenticates",
      },
      {
        from: SERVER_STATES.active,
        to: SERVER_STATES.revokedFamily,
        label: "logout revokes this family",
      },
      {
        from: SERVER_STATES.rotated,
        to: SERVER_STATES.revokedFamily,
        label: "logout revokes rotated successor in family",
      },
      {
        from: SERVER_STATES.revokedFamily,
        to: "otherBrowser",
        label: "other browser family still authenticates",
      },
      {
        from: SERVER_STATES.active,
        to: SERVER_STATES.allRevoked,
        label: "password reset revokes all user sessions",
      },
      {
        from: SERVER_STATES.active,
        to: SERVER_STATES.allRevoked,
        label: "account deletion revokes all user sessions",
      },
      {
        from: SERVER_STATES.active,
        to: SERVER_STATES.expired,
        label: "7 days elapsed token fails authentication",
      },
      {
        from: SERVER_STATES.mfaPending,
        to: SERVER_STATES.expired,
        label: "10 minute challenge expired or token expired",
      },
      {
        from: SERVER_STATES.expired,
        to: SERVER_STATES.anonymous,
        label: "sign in again for a new family",
      },
      {
        from: SERVER_STATES.allRevoked,
        to: SERVER_STATES.anonymous,
        label: "all tokens fail authentication",
      },
    ],
  },
  {
    id: "session-client-revision",
    title: "Client auth revision and cross-tab clearing",
    description:
      "A stale 401 or stale focus response never clears a newer sign-in revision. Focus clearing requires null or mismatched user id; storage acts only on a set, and BroadcastChannel only on signed-out.",
    states: [
      CLIENT_STATES.signedOut,
      CLIENT_STATES.signedIn,
      CLIENT_STATES.staleIgnored,
      CLIENT_STATES.cleared,
    ],
    transitions: [
      {
        from: "[*]",
        to: CLIENT_STATES.signedOut,
        label: "no session",
      },
      {
        from: CLIENT_STATES.signedOut,
        to: CLIENT_STATES.signedIn,
        label: "sign in increments auth revision",
      },
      {
        from: CLIENT_STATES.signedIn,
        to: CLIENT_STATES.signedIn,
        label: "newer sign in increments revision again",
      },
      {
        from: CLIENT_STATES.signedIn,
        to: CLIENT_STATES.staleIgnored,
        label: "stale 401 from request started before current revision",
      },
      {
        from: CLIENT_STATES.staleIgnored,
        to: CLIENT_STATES.signedIn,
        label: "newer session remains signed in",
      },
      {
        from: CLIENT_STATES.signedIn,
        to: CLIENT_STATES.cleared,
        label: "current revision 401 or sign out",
      },
      {
        from: CLIENT_STATES.signedIn,
        to: CLIENT_STATES.cleared,
        label: "focus recheck sees null or different user id",
      },
      {
        from: CLIENT_STATES.signedIn,
        to: CLIENT_STATES.signedIn,
        label: "focus recheck sees same user id or stale revision",
      },
      {
        from: CLIENT_STATES.signedIn,
        to: CLIENT_STATES.cleared,
        label: "storage key set or signed-out broadcast message",
      },
      {
        from: CLIENT_STATES.signedIn,
        to: CLIENT_STATES.signedIn,
        label: "storage removal wrong key or wrong broadcast type ignored",
      },
      {
        from: CLIENT_STATES.signedIn,
        to: CLIENT_STATES.signedIn,
        label: "CSRF or origin failure changes nothing",
      },
      {
        from: CLIENT_STATES.cleared,
        to: CLIENT_STATES.signedOut,
        label: "private state cleared and revision incremented",
      },
      {
        from: CLIENT_STATES.cleared,
        to: CLIENT_STATES.signedIn,
        label: "sign in again",
      },
    ],
  },
]);

export function createSessionWorld({
  now = 1_700_000_000_000,
  users = {
    u1: {
      id: "u1",
      email: "u1@example.invalid",
      role: "student",
      password: "password-u1",
    },
    u2: {
      id: "u2",
      email: "u2@example.invalid",
      role: "coach",
      password: "password-u2",
    },
  },
} = {}) {
  return {
    now,
    nextId: 1,
    users: structuredClone(users),
    sessions: {},
    accountTokens: {},
    browsers: {
      A: { token: null, csrf: null },
      B: { token: null, csrf: null },
      C: { token: null, csrf: null },
    },
  };
}

export function authenticate(world, token) {
  if (typeof token !== "string" || !token) return null;
  const session = world.sessions[token];
  if (!session) return null;
  if (session.expiresAt <= world.now) return null;
  const user = world.users[session.userId];
  if (!user) return null;
  return { user, session };
}

export function login(world, browser, userId, password) {
  const next = structuredClone(world);
  const user = next.users[userId];
  if (!user) return { ok: false, status: 401, world };
  if (password !== undefined && password !== user.password)
    return { ok: false, status: 401, world };
  const previous = world.browsers[browser]?.token;
  if (previous && next.sessions[previous]) delete next.sessions[previous];
  const token = `tok-${next.nextId++}`;
  const familyId = `fam-${next.nextId++}`;
  const csrf = `csrf-${token}`;
  const isCoach = user.role === "coach";
  const session = {
    token,
    userId: user.id,
    role: user.role,
    csrf,
    familyId,
    expiresAt: next.now + SESSION_LIFETIME_MS,
    mfaVerified: false,
    challengeUntil: isCoach ? next.now + MFA_CHALLENGE_MS : null,
  };
  next.sessions[token] = session;
  next.browsers[browser] = { token, csrf };
  return {
    ok: true,
    status: 200,
    world: next,
    token,
    csrf,
    familyId,
    userId: user.id,
    session,
  };
}

export function logout(world, browser) {
  const current = world.browsers[browser];
  const auth = authenticate(world, current?.token);
  if (!auth) return { ok: false, status: 401, world };
  const next = structuredClone(world);
  const familyTokens = Object.entries(next.sessions)
    .filter(
      ([, session]) =>
        session.userId === auth.session.userId &&
        session.familyId === auth.session.familyId,
    )
    .map(([token]) => token);
  for (const token of familyTokens) delete next.sessions[token];
  next.browsers[browser] = { token: null, csrf: null };
  return {
    ok: true,
    status: 200,
    world: next,
    userId: auth.session.userId,
    familyId: auth.session.familyId,
    revokedTokens: familyTokens,
  };
}

export function mfaVerify(world, browser) {
  const current = world.browsers[browser];
  const auth = authenticate(world, current?.token);
  if (!auth) return { ok: false, status: 401, world };
  if (auth.user.role !== "coach") return { ok: false, status: 403, world };
  if (
    !auth.session.mfaVerified &&
    (!auth.session.challengeUntil || auth.session.challengeUntil <= world.now)
  )
    return { ok: false, status: 401, world };
  const next = structuredClone(world);
  const oldToken = auth.session.token;
  delete next.sessions[oldToken];
  const token = `tok-${next.nextId++}`;
  const csrf = `csrf-${token}`;
  const session = {
    ...auth.session,
    token,
    csrf,
    expiresAt: next.now + SESSION_LIFETIME_MS,
    mfaVerified: true,
    challengeUntil: null,
  };
  next.sessions[token] = session;
  next.browsers[browser] = { token, csrf };
  return {
    ok: true,
    status: 200,
    world: next,
    userId: auth.user.id,
    oldToken,
    newToken: token,
    familyId: auth.session.familyId,
  };
}

export function failRequest(
  world,
  { browser, method = "POST", originOk = true, csrfOk = true } = {},
) {
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    if (!originOk) return { ok: false, status: 403, error: "origin", world };
    const auth = authenticate(world, world.browsers[browser]?.token);
    if (auth && !csrfOk)
      return { ok: false, status: 403, error: "csrf", world };
  }
  return { ok: true, status: 200, world };
}

export function resetPassword(world, userId, newPassword = "new-password") {
  if (!world.users[userId]) return { ok: false, status: 400, world };
  const next = structuredClone(world);
  next.users[userId].password = newPassword;
  for (const [token, session] of Object.entries(next.sessions))
    if (session.userId === userId) delete next.sessions[token];
  for (const [value, accountToken] of Object.entries(next.accountTokens))
    if (accountToken.userId === userId) delete next.accountTokens[value];
  return { ok: true, status: 200, world: next, userId };
}

export function deleteAccount(world, userId) {
  if (!world.users[userId]) return { ok: false, status: 404, world };
  const next = structuredClone(world);
  delete next.users[userId];
  for (const [token, session] of Object.entries(next.sessions))
    if (session.userId === userId) delete next.sessions[token];
  for (const [value, accountToken] of Object.entries(next.accountTokens))
    if (accountToken.userId === userId) delete next.accountTokens[value];
  return { ok: true, status: 200, world: next, userId };
}

export function advanceTime(world, milliseconds) {
  const next = structuredClone(world);
  next.now += Math.max(0, milliseconds);
  return next;
}

export function createClientState() {
  return {
    user: null,
    csrf: null,
    authRevision: 0,
    nextRequest: 1,
    requests: {},
  };
}

function clearSignedIn(client) {
  const next = structuredClone(client);
  next.authRevision += 1;
  next.user = null;
  next.csrf = null;
  return next;
}

export function signIn(client, user) {
  const next = structuredClone(client);
  next.authRevision += 1;
  next.user = { ...user };
  next.csrf = `csrf-${user.id}-${next.authRevision}`;
  return next;
}

export function signOut(client) {
  return clearSignedIn(client);
}

export function startRequest(client, path = "/dashboard") {
  const next = structuredClone(client);
  const requestId = `r${next.nextRequest++}`;
  next.requests[requestId] = {
    revision: client.authRevision,
    path,
  };
  return { state: next, requestId, revision: client.authRevision };
}

export function completeUnauthorized(
  client,
  requestId,
  { message = "Please sign in to continue." } = {},
) {
  const request = client.requests[requestId];
  if (!request) return { state: client, cleared: false, handled: false };
  if (
    CREDENTIAL_ROUTES.has(request.path) ||
    /password is incorrect/i.test(message)
  )
    return { state: client, cleared: false, handled: false };
  if (request.revision !== client.authRevision || !client.user)
    return { state: client, cleared: false, handled: false };
  return { state: clearSignedIn(client), cleared: true, handled: true };
}

export function focusRecheck(
  client,
  { revision = client.authRevision, serverUser = null } = {},
) {
  if (!client.user || revision !== client.authRevision)
    return { state: client, cleared: false, mismatch: false };
  if (!serverUser)
    return { state: clearSignedIn(client), cleared: true, mismatch: false };
  if (serverUser.id !== client.user.id)
    return { state: clearSignedIn(client), cleared: true, mismatch: true };
  return { state: client, cleared: false, mismatch: false };
}

export function storageEvent(client, event = {}) {
  if (
    !event ||
    event.key !== SESSION_ENDED_KEY ||
    event.newValue === null ||
    event.newValue === undefined
  )
    return { state: client, cleared: false };
  if (!client.user) return { state: client, cleared: false };
  return { state: clearSignedIn(client), cleared: true };
}

export function broadcastMessage(client, message) {
  if (!message || typeof message !== "object" || message.type !== "signed-out")
    return { state: client, cleared: false };
  if (!client.user) return { state: client, cleared: false };
  return { state: clearSignedIn(client), cleared: true };
}
