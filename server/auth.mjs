import { randomUUID } from "node:crypto";
import { z } from "zod";
import { coachMfaRequired, mfaRoutes, publicMfaUser } from "./mfa.mjs";
import {
  token,
  digest,
  passwordHash,
  passwordMatches,
  fail,
  publicUser,
} from "./security.mjs";

const credentials = z.object({
  email: z
    .string()
    .email()
    .max(254)
    .transform((v) => v.toLowerCase().trim()),
  password: z.string().min(12).max(128),
});
// Short, missing or malformed links are a normal user mistake, not a schema
// detail to expose. Keep the same wording the client shows.
const invalidLinkMessage =
  "This link is invalid or has expired. Request a new one.";
const linkToken = z.string().min(32).max(100);
export const SIGN_IN_ACCOUNT_LIMIT = { max: 12, timeWindow: "15 minutes" };
export const SIGN_IN_ADDRESS_LIMIT = { max: 40, timeWindow: "15 minutes" };
export async function authRoutes(app, { db, config, sendMail, report }) {
  const cookieName = config.production ? "__Host-jathleteb" : "jathleteb";
  const cookieOptions = {
    path: "/",
    httpOnly: true,
    secure: config.production,
    sameSite: "lax",
  };
  app.decorateReply("clearSession", function () {
    this.clearCookie(cookieName, cookieOptions);
  });
  const dummyHash = await passwordHash(token());
  async function session(
    reply,
    user,
    connection = db,
    mfaVerified = false,
    familyId = token(),
  ) {
    const value = token();
    const csrf = token();
    const mfa =
      user.role === "coach"
        ? (
            await connection.query(
              "SELECT enabled_at FROM coach_mfa WHERE user_id=$1",
              [user.id],
            )
          ).rows[0]
        : null;
    await connection.query(
      "INSERT INTO sessions(token_hash,user_id,csrf,expires_at,mfa_verified,mfa_challenge_until,family_id) VALUES($1,$2,$3,now()+interval '7 days',$4,CASE WHEN $5 THEN now()+interval '10 minutes' ELSE NULL END,$6)",
      [
        digest(value),
        user.id,
        csrf,
        mfaVerified,
        user.role === "coach" && !mfaVerified,
        familyId,
      ],
    );
    reply.setCookie(cookieName, value, {
      ...cookieOptions,
      maxAge: 7 * 86400,
    });
    return {
      user: publicUser(
        publicMfaUser(
          {
            ...user,
            mfa_enabled_at: mfa?.enabled_at,
            mfa_verified: mfaVerified,
          },
          config,
        ),
      ),
      csrf,
    };
  }
  app.decorateRequest("user", null);
  app.decorateRequest("session", null);
  app.addHook("preHandler", async (request) => {
    const value = request.cookies[cookieName];
    if (!value) return;
    const result = await db.query(
      "SELECT u.*,s.csrf,s.token_hash,s.mfa_verified,s.mfa_challenge_until,COALESCE(s.family_id,s.token_hash) AS family_id,m.enabled_at AS mfa_enabled_at FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN coach_mfa m ON m.user_id=u.id WHERE s.token_hash=$1 AND s.expires_at>now()",
      [digest(value)],
    );
    if (result.rows[0]) {
      request.user = result.rows[0];
      request.session = result.rows[0];
    }
  });
  app.decorate("requireUser", async (request) => {
    if (!request.user) fail(401, "Please sign in to continue.");
  });
  app.decorate("requireCoach", async (request) => {
    if (!request.user) fail(401, "Please sign in to continue.");
    if (request.user.role !== "coach") fail(403, "Coach access is required.");
    if (coachMfaRequired(request.user, config) && !request.session.mfa_verified)
      fail(403, "Complete your coach security check first.");
  });
  app.addHook("preHandler", async (request) => {
    if (
      ["GET", "HEAD", "OPTIONS"].includes(request.method) ||
      request.url === "/api/stripe/webhook"
    )
      return;
    const allowedOrigins = new Set([
      config.origin,
      ...(config.allowedOrigins ?? []),
    ]);
    if (
      typeof request.headers.origin !== "string" ||
      !allowedOrigins.has(request.headers.origin)
    )
      fail(403, "The request origin is not allowed.");
    if (
      request.user &&
      request.headers["x-csrf-token"] !== request.session.csrf
    )
      fail(403, "Your session needs to be refreshed.");
  });
  const securityRoutes = new Set([
    "/api/session",
    "/api/health",
    "/api/auth/login",
    "/api/auth/logout",
    "/api/auth/forgot",
    "/api/auth/reset",
    "/api/auth/verify",
    "/api/auth/resend",
    "/api/auth/mfa/setup",
    "/api/auth/mfa/confirm",
    "/api/auth/mfa/verify",
    "/api/auth/mfa/recovery-codes",
  ]);
  app.addHook("preHandler", async (request) => {
    const route = request.routeOptions.url;
    if (
      route?.startsWith("/api/") &&
      request.user &&
      coachMfaRequired(request.user, config) &&
      !request.session.mfa_verified &&
      !securityRoutes.has(route)
    )
      fail(403, "Complete your coach security check first.");
  });
  app.get("/api/session", async (request) => ({
    user: request.user ? publicUser(publicMfaUser(request.user, config)) : null,
    csrf: request.session?.csrf ?? null,
  }));
  const authLimit = { rateLimit: { max: 12, timeWindow: "15 minutes" } };
  // Failed sign-ins are keyed on the normalised account (hashed) so one
  // account cannot exhaust the limit for others behind a shared proxy.
  // Successful sign-ins are refunded and do not count against the account.
  const signInFailures = app.createRateLimit({
    max: SIGN_IN_ACCOUNT_LIMIT.max,
    timeWindow: SIGN_IN_ACCOUNT_LIMIT.timeWindow,
    keyGenerator: (request) => `signin-account:${request.signInAccountKey}`,
  });
  // A looser per-address backstop still limits one client spraying many
  // accounts. It uses the same trusted-proxy resolution as global limits.
  const loginLimit = {
    rateLimit: {
      max: SIGN_IN_ADDRESS_LIMIT.max,
      timeWindow: SIGN_IN_ADDRESS_LIMIT.timeWindow,
      keyGenerator: app.rateLimitIp,
    },
  };
  async function createAccountLink(user, purpose) {
    const value = token();
    await db.query(
      "INSERT INTO account_tokens(token_hash,user_id,purpose,expires_at) VALUES($1,$2,$3,now()+interval '30 minutes')",
      [digest(value), user.id, purpose],
    );
    return `${config.origin}/learn/${purpose}?token=${value}`;
  }
  async function accountLink(user, purpose) {
    const url = await createAccountLink(user, purpose);
    await sendMail(user.email, purpose, url);
    return config.devMail ? url : undefined;
  }
  app.post(
    "/api/auth/register",
    { config: authLimit },
    async (request, reply) => {
      const body = credentials
        .extend({ name: z.string().trim().min(1).max(80) })
        .parse(request.body);
      const hash = await passwordHash(body.password);
      const user = {
        id: randomUUID(),
        email: body.email,
        name: body.name,
        role: "student",
        verified: false,
      };
      try {
        await db.query(
          "INSERT INTO users(id,email,name,password_hash) VALUES($1,$2,$3,$4)",
          [user.id, user.email, user.name, hash],
        );
      } catch (error) {
        if (error.code === "23505")
          fail(
            409,
            "An account cannot be created with those details. Try signing in or resetting your password.",
          );
        throw error;
      }
      const verificationUrl = await createAccountLink(user, "verify");
      let deliveryFailed = false;
      try {
        await sendMail(user.email, "verify", verificationUrl);
      } catch {
        // Account creation has already succeeded. Keep the customer signed in
        // so they can resend verification when delivery is available again.
        deliveryFailed = true;
      }
      return {
        ...(await db.transaction(async (tx) => {
          const current = (
            await tx.query("SELECT * FROM users WHERE id=$1 FOR UPDATE", [
              user.id,
            ])
          ).rows[0];
          if (!current || current.password_hash !== hash)
            fail(401, "Please sign in again to continue.");
          return session(reply, current, tx);
        })),
        message: deliveryFailed
          ? "Account created, but we could not send your verification email. Open Account to resend it."
          : config.devMail
            ? "Local preview: use the verification link below."
            : "Check your email to verify your account.",
        verificationEmail: deliveryFailed ? "failed" : "sent",
        devLink: config.devMail ? verificationUrl : undefined,
      };
    },
  );
  app.post(
    "/api/auth/login",
    { config: loginLimit },
    async (request, reply) => {
      const { email, password } = credentials.parse(request.body);
      request.signInAccountKey = digest(email);
      const account = await signInFailures(request);
      if (account.isExceeded) {
        reply.header("x-ratelimit-limit", account.max);
        reply.header("x-ratelimit-remaining", 0);
        reply.header("x-ratelimit-reset", account.ttlInSeconds);
        reply.header("retry-after", account.ttlInSeconds);
        const minutes = Math.max(1, Math.ceil(account.ttlInSeconds / 60));
        fail(
          429,
          `Rate limit exceeded, retry in ${minutes} minute${minutes === 1 ? "" : "s"}`,
        );
      }
      const user = (
        await db.query("SELECT * FROM users WHERE email=$1", [email])
      ).rows[0];
      const valid = await passwordMatches(
        password,
        user?.password_hash ?? dummyHash,
      );
      if (!user || !valid) fail(401, "Email or password is incorrect.");
      const result = await db.transaction(async (tx) => {
        // Verify the expensive hash outside the lock, then bind issuance to the
        // same credential under the account lock used by reset and deletion.
        const current = (
          await tx.query("SELECT * FROM users WHERE id=$1 FOR UPDATE", [
            user.id,
          ])
        ).rows[0];
        if (!current || current.password_hash !== user.password_hash)
          fail(401, "Email or password is incorrect.");
        if (request.session)
          await tx.query("DELETE FROM sessions WHERE token_hash=$1", [
            request.session.token_hash,
          ]);
        return session(reply, current, tx);
      });
      // Successful sign-ins do not count against the account's failure limit.
      await signInFailures(request, { refund: true });
      return result;
    },
  );
  app.post(
    "/api/auth/logout",
    { preHandler: app.requireUser },
    async (request, reply) => {
      await db.transaction(async (tx) => {
        // Match factor/reset lock order. MFA may have rotated this browser's
        // cookie after authentication; revoke its successor too, without
        // signing out another independently authenticated browser.
        await tx.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [
          request.user.id,
        ]);
        await tx.query(
          "DELETE FROM sessions WHERE user_id=$1 AND (family_id=$2 OR (family_id IS NULL AND token_hash=$2))",
          [request.user.id, request.session.family_id],
        );
      });
      reply.clearSession();
      return { ok: true };
    },
  );
  app.post("/api/auth/forgot", { config: authLimit }, async (request) => {
    const { email } = credentials.pick({ email: true }).parse(request.body);
    const user = (await db.query("SELECT * FROM users WHERE email=$1", [email]))
      .rows[0];
    let devLink;
    if (user) {
      // A delivery failure must not change the public response for this address.
      try {
        devLink = await accountLink(user, "reset");
      } catch (error) {
        report("password-reset-delivery-failed", { error });
      }
    }
    return {
      message: "If that account exists, a reset link has been sent.",
      devLink,
    };
  });
  app.post("/api/auth/verify", { config: authLimit }, async (request) => {
    const parsedToken = linkToken.safeParse(request.body?.token);
    if (!parsedToken.success) fail(400, invalidLinkMessage);
    const value = parsedToken.data;
    await db.transaction(async (tx) => {
      const pending = (
        await tx.query(
          "SELECT user_id FROM account_tokens WHERE token_hash=$1 AND purpose='verify' AND expires_at>now()",
          [digest(value)],
        )
      ).rows[0];
      if (!pending)
        fail(400, "That verification link has expired or was already used.");
      // Match reset/deletion lock ordering: account first, then its tokens.
      await tx.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [
        pending.user_id,
      ]);
      const rows = await tx.query(
        "DELETE FROM account_tokens WHERE token_hash=$1 AND purpose='verify' AND expires_at>now() RETURNING user_id",
        [digest(value)],
      );
      if (!rows.rows[0])
        fail(400, "That verification link has expired or was already used.");
      await tx.query("UPDATE users SET verified=true WHERE id=$1", [
        rows.rows[0].user_id,
      ]);
    });
    return { message: "Email verified. You can continue learning." };
  });
  app.post(
    "/api/auth/resend",
    { preHandler: app.requireUser, config: authLimit },
    async (request) => {
      if (request.user.verified)
        return { message: "Your email is already verified." };
      const devLink = await accountLink(request.user, "verify");
      return {
        message: config.devMail
          ? "Local email preview is ready."
          : "A new verification link has been sent.",
        devLink,
      };
    },
  );
  app.post("/api/auth/reset", { config: authLimit }, async (request, reply) => {
    const parsedToken = linkToken.safeParse(request.body?.token);
    if (!parsedToken.success) fail(400, invalidLinkMessage);
    const parsedPassword = credentials.shape.password.safeParse(
      request.body?.password,
    );
    if (!parsedPassword.success)
      fail(400, "Password must be between 12 and 128 characters.");
    const value = parsedToken.data;
    const password = parsedPassword.data;
    const hash = await passwordHash(password);
    await db.transaction(async (tx) => {
      const candidate = (
        await tx.query(
          "SELECT user_id FROM account_tokens WHERE token_hash=$1 AND purpose='reset' AND expires_at>now()",
          [digest(value)],
        )
      ).rows[0];
      if (!candidate)
        fail(400, "That reset link has expired or was already used.");
      // Always lock the account before tokens/sessions, matching deletion.
      await tx.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [
        candidate.user_id,
      ]);
      const row = (
        await tx.query(
          "DELETE FROM account_tokens WHERE token_hash=$1 AND user_id=$2 AND purpose='reset' AND expires_at>now() RETURNING user_id",
          [digest(value), candidate.user_id],
        )
      ).rows[0];
      if (!row) fail(400, "That reset link has expired or was already used.");
      await tx.query("UPDATE users SET password_hash=$1 WHERE id=$2", [
        hash,
        row.user_id,
      ]);
      await tx.query("DELETE FROM sessions WHERE user_id=$1", [row.user_id]);
      await tx.query(
        "DELETE FROM account_tokens WHERE user_id=$1 AND purpose='reset'",
        [row.user_id],
      );
    });
    reply.clearSession();
    return { message: "Password updated. Sign in with your new password." };
  });
  app.patch(
    "/api/profile",
    { preHandler: app.requireUser },
    async (request) => {
      const { name } = z
        .object({ name: z.string().trim().min(1).max(80) })
        .parse(request.body);
      const updated = (
        await db.query(
          "UPDATE users SET name=$1 WHERE id=$2 RETURNING id,email,name,role,verified",
          [name, request.user.id],
        )
      ).rows[0];
      if (!updated) fail(401, "Please sign in again to continue.");
      return {
        user: publicUser(
          publicMfaUser({ ...request.user, ...updated }, config),
        ),
      };
    },
  );
  await mfaRoutes(app, { db, config, issueSession: session });
}
