import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { TOTP, Secret } from "otpauth";
import { z } from "zod";
import { digest, fail, passwordMatches } from "./security.mjs";

export function mfaKey(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(value))
    throw new Error(
      "COACH_MFA_KEY must be a base64-encoded random 32-byte key.",
    );
  const key = Buffer.from(value, "base64");
  if (key.length !== 32 || key.toString("base64") !== value)
    throw new Error("Invalid COACH_MFA_KEY.");
  return key;
}
export function encryptMfa(secret, key, userId) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(`jathleteb-coach-mfa:${userId}`));
  const data = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
export function decryptMfa(value, key, userId) {
  const bytes = Buffer.from(value, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(`jathleteb-coach-mfa:${userId}`));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([
    cipher.update(bytes.subarray(28)),
    cipher.final(),
  ]).toString("utf8");
}
export const coachMfaRequired = (user, config) =>
  user.role === "coach" &&
  Boolean(config.coachMfaRequired || user.mfa_enabled_at);

export function publicMfaUser(user, config) {
  return {
    ...user,
    ...(user.role === "coach"
      ? {
          mfa: {
            required: coachMfaRequired(user, config),
            enabled: Boolean(user.mfa_enabled_at),
            verified: Boolean(user.mfa_verified),
          },
        }
      : {}),
  };
}

function totp(secret, email) {
  return new TOTP({
    issuer: "JATHLETEB",
    label: email,
    secret,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
  });
}
function recoveryCodes(userId) {
  const codes = Array.from({ length: 10 }, () =>
    randomBytes(16).toString("hex").match(/.{8}/g).join("-"),
  );
  return {
    codes,
    hashes: codes.map((code) =>
      digest(`${userId}:${code.replaceAll("-", "")}`),
    ),
  };
}
const passwordBody = z.object({ password: z.string().min(12).max(128) });
const codeBody = z.object({ code: z.string().trim().min(6).max(64) });

export async function mfaRoutes(app, { db, config, issueSession }) {
  const key = config.coachMfaKey ? mfaKey(config.coachMfaKey) : null;
  if (config.coachMfaRequired && !key)
    throw new Error("Coach MFA requires COACH_MFA_KEY.");
  // Keep the early IP limit even when the request has no valid session.
  // After authentication, also bound each action across a coach's sessions.
  const limits = { max: 10, timeWindow: "15 minutes" };
  const accountLimit = app.createRateLimit({
    ...limits,
    keyGenerator: (request) => `${request.routeOptions.url}:${request.user.id}`,
  });
  const options = {
    config: { rateLimit: limits },
    async preHandler(request, reply) {
      await app.requireUser(request);
      const limit = await accountLimit(request);
      if (limit.isExceeded) {
        reply.header("Retry-After", limit.ttlInSeconds);
        fail(429, "Too many security attempts. Please try again later.");
      }
    },
  };
  async function account(request, tx) {
    const user = (
      await tx.query("SELECT * FROM users WHERE id=$1 FOR UPDATE", [
        request.user.id,
      ])
    ).rows[0];
    const session = (
      await tx.query(
        "SELECT * FROM sessions WHERE user_id=$1 AND token_hash=$2 AND expires_at>now()",
        [request.user.id, request.session.token_hash],
      )
    ).rows[0];
    if (!user || !session) fail(401, "Please sign in again.");
    if (user.role !== "coach") fail(403, "Coach access is required.");
    if (!user.verified)
      fail(403, "Verify your email before setting up coach security.");
    if (!key) fail(503, "Coach security is not configured.");
    if (
      !session.mfa_verified &&
      (!session.mfa_challenge_until ||
        new Date(session.mfa_challenge_until).getTime() <= Date.now())
    )
      fail(401, "Your security check has expired. Sign in again.");
    await tx.query(
      "INSERT INTO coach_mfa(user_id) VALUES($1) ON CONFLICT DO NOTHING",
      [user.id],
    );
    const state = (
      await tx.query("SELECT * FROM coach_mfa WHERE user_id=$1", [user.id])
    ).rows[0];
    if (
      state.locked_until &&
      new Date(state.locked_until).getTime() > Date.now()
    )
      fail(
        429,
        "Too many security attempts. Wait 15 minutes, then sign in again.",
      );
    return { user, session, state };
  }
  async function failed(tx, userId, reason = "code") {
    // Return a result instead of throwing inside the transaction, so failed
    // attempts and account-wide lockout survive rollback and host restarts.
    await tx.query(
      `UPDATE coach_mfa SET
      locked_until=CASE WHEN failed_attempts>=5 THEN now()+interval '15 minutes' ELSE NULL END,
      failed_attempts=CASE WHEN failed_attempts>=5 THEN 0 ELSE failed_attempts+1 END
      WHERE user_id=$1`,
      [userId],
    );
    return { invalid: true, reason };
  }
  function acceptedCounter(secret, email, code, lastCounter) {
    if (!/^\d{6}$/.test(code)) return null;
    const generator = totp(secret, email),
      timestamp = Date.now();
    const delta = generator.validate({
      token: code,
      timestamp,
      window: 1,
      afterCounter: Number(lastCounter),
    });
    return delta === null ? null : generator.counter({ timestamp }) + delta;
  }
  const invalid = (result) => {
    if (result.invalid)
      fail(
        400,
        result.reason === "password"
          ? "That password is incorrect."
          : "That security code is invalid or has already been used.",
      );
    return result;
  };
  app.post("/api/auth/mfa/setup", options, async (request) => {
    const { password } = passwordBody.parse(request.body);
    const matches = await passwordMatches(password, request.user.password_hash);
    const result = await db.transaction(async (tx) => {
      const { user, state } = await account(request, tx);
      if (!matches || user.password_hash !== request.user.password_hash)
        return failed(tx, user.id, "password");
      if (state.enabled_at)
        fail(409, "Your authenticator is already connected.");
      const secret = new Secret({ size: 20 }).base32;
      await tx.query(
        `UPDATE coach_mfa SET pending_ciphertext=$1,pending_session=$2,
        pending_until=now()+interval '10 minutes' WHERE user_id=$3`,
        [encryptMfa(secret, key, user.id), request.session.token_hash, user.id],
      );
      return { secret, uri: totp(secret, user.email).toString() };
    });
    return invalid(result);
  });
  app.post("/api/auth/mfa/confirm", options, async (request, reply) => {
    const { code } = codeBody.parse(request.body);
    const result = await db.transaction(async (tx) => {
      const { user, state } = await account(request, tx);
      if (state.enabled_at)
        fail(409, "Your authenticator is already connected.");
      if (
        !state.pending_ciphertext ||
        state.pending_session !== request.session.token_hash ||
        new Date(state.pending_until).getTime() <= Date.now()
      )
        fail(400, "Authenticator setup expired. Start again.");
      const secret = decryptMfa(state.pending_ciphertext, key, user.id);
      const counter = acceptedCounter(secret, user.email, code, -1);
      if (counter === null) return failed(tx, user.id);
      const recovery = recoveryCodes(user.id);
      await tx.query(
        `UPDATE coach_mfa SET secret_ciphertext=pending_ciphertext,enabled_at=now(),
        pending_ciphertext=NULL,pending_session=NULL,pending_until=NULL,last_counter=$1,
        recovery_hashes=$2,failed_attempts=0,locked_until=NULL WHERE user_id=$3`,
        [counter, JSON.stringify(recovery.hashes), user.id],
      );
      await tx.query("DELETE FROM sessions WHERE user_id=$1", [user.id]);
      return {
        ...(await issueSession(
          reply,
          user,
          tx,
          true,
          request.session.family_id,
        )),
        recoveryCodes: recovery.codes,
      };
    });
    return invalid(result);
  });
  async function consume(tx, user, state, code) {
    const counter = acceptedCounter(
      decryptMfa(state.secret_ciphertext, key, user.id),
      user.email,
      code,
      state.last_counter,
    );
    const recoveryHash = /^[a-f\d-]+$/i.test(code)
      ? digest(`${user.id}:${code.toLowerCase().replaceAll("-", "")}`)
      : "";
    const recovery = state.recovery_hashes.includes(recoveryHash);
    if (counter === null && !recovery) return false;
    await tx.query(
      "UPDATE coach_mfa SET last_counter=$1,recovery_hashes=$2,failed_attempts=0,locked_until=NULL WHERE user_id=$3",
      [
        counter ?? state.last_counter,
        JSON.stringify(
          state.recovery_hashes.filter((hash) => hash !== recoveryHash),
        ),
        user.id,
      ],
    );
    return true;
  }
  app.post("/api/auth/mfa/verify", options, async (request, reply) => {
    const { code } = codeBody.parse(request.body);
    const result = await db.transaction(async (tx) => {
      const { user, state } = await account(request, tx);
      if (!state.enabled_at) fail(409, "Connect your authenticator first.");
      if (!(await consume(tx, user, state, code))) return failed(tx, user.id);
      await tx.query("DELETE FROM sessions WHERE token_hash=$1", [
        request.session.token_hash,
      ]);
      return issueSession(reply, user, tx, true, request.session.family_id);
    });
    return invalid(result);
  });
  app.post("/api/auth/mfa/recovery-codes", options, async (request) => {
    const { password, code } = passwordBody.merge(codeBody).parse(request.body);
    const matches = await passwordMatches(password, request.user.password_hash);
    const result = await db.transaction(async (tx) => {
      const { user, session, state } = await account(request, tx);
      if (!session.mfa_verified || !state.enabled_at)
        fail(403, "Complete your security check first.");
      if (!matches || user.password_hash !== request.user.password_hash)
        return failed(tx, user.id, "password");
      if (!(await consume(tx, user, state, code))) return failed(tx, user.id);
      const recovery = recoveryCodes(user.id);
      await tx.query(
        "UPDATE coach_mfa SET recovery_hashes=$1 WHERE user_id=$2",
        [JSON.stringify(recovery.hashes), user.id],
      );
      return { recoveryCodes: recovery.codes };
    });
    return invalid(result);
  });
}
