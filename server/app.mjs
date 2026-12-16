import { confirmationWorker } from "./confirmations.mjs";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import multipart from "@fastify/multipart";
import staticPlugin from "@fastify/static";
import helmet from "@fastify/helmet";
import Stripe from "stripe";
import path from "node:path";
import { rateLimitIp } from "./proxy.mjs";
import { readFile } from "node:fs/promises";
import { authRoutes } from "./auth.mjs";
import { learningRoutes } from "./learning.mjs";
import { adminRoutes } from "./admin.mjs";
import { mediaRoutes } from "./media.mjs";
import { paymentRoutes } from "./payments.mjs";
import { fail } from "./security.mjs";
import { coachingRoutes, validateCoachingConfig } from "./coaching.mjs";
import { validateCoursePriceConfig } from "./course-prices.mjs";
import { planReviewRoutes } from "./plan-reviews.mjs";
import { trialRoutes } from "./trial.mjs";
import { assistantGuideRoutes } from "./assistant-guides.mjs";
import { supportRoutes } from "./support.mjs";
import { progressRoutes } from "./progress.mjs";
import { accountRoutes } from "./account.mjs";

// Top-level pages the learning client renders (src/platform/learningRoutes.ts),
// with or without the /learn/demo prefix. The client picks the page from the
// first segment only, so deeper paths such as /learn/course/<id> follow it.
// static.test.mjs imports the client list and fails if a client page is
// missing here.
const learningPages = new Set([
  "",
  "account",
  "admin",
  "assistant",
  "checkins",
  "course",
  "courses",
  "forgot",
  "login",
  "progress",
  "register",
  "reset",
  "security",
  "training",
  "trial",
  "verify",
  "workouts",
]);
// "page" for a client page, "unknown" for any other /learn page, "file" for a
// missing file, or null outside /learn.
function learningRoute(url) {
  const pathname = url.split(/[?#]/, 1)[0];
  if (!/^\/learn(?:\/|$)/.test(pathname)) return null;
  const segments = pathname.split("/").filter(Boolean).slice(1);
  if (/\.[A-Za-z0-9]+$/.test(segments.at(-1) ?? "")) return "file";
  if (segments[0] === "demo") segments.shift();
  return learningPages.has(segments[0] ?? "") ? "page" : "unknown";
}

export async function buildApp({
  db,
  config,
  stripe: stripeOverride,
  sendMail: mailOverride,
  sendNotice: noticeOverride,
  writeError = (line) => console.error(line),
}) {
  validateCoachingConfig(config);
  validateCoursePriceConfig(config);
  const app = Fastify({
    logger: false,
    bodyLimit: 1024 * 1024,
    trustProxy: config.trustedProxy ?? false,
  });
  app.decorate("rateLimitIp", (request) => rateLimitIp(request, config));
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cookie);
  await app.register(rateLimit, {
    keyGenerator: app.rateLimitIp,
    max: 180,
    timeWindow: "1 minute",
    allowList: (request) => !request.url.startsWith("/api/"),
  });
  const mediaMaxMb = config.mediaMaxMb ?? 500;
  if (!Number.isInteger(mediaMaxMb) || mediaMaxMb < 1 || mediaMaxMb > 5000)
    throw new Error("MEDIA_MAX_MB must be a whole number from 1 to 5000.");
  await app.register(multipart, {
    limits: {
      fileSize: mediaMaxMb * 1024 * 1024,
      files: 1,
      fields: 0,
      parts: 1,
    },
  });
  const websiteConfig = JSON.parse(
    await readFile(new URL("../vercel.json", import.meta.url), "utf8"),
  );
  const websiteHeaders = websiteConfig.headers.find(
    (rule) => rule.source === "/(.*)",
  ).headers;
  const websiteCachePolicy = (source) =>
    websiteConfig.headers
      .find((rule) => rule.source === source)
      .headers.find((header) => header.key === "Cache-Control").value;
  const assetCachePolicy = websiteCachePolicy("/assets/(.*)");
  const imageCachePolicy = websiteCachePolicy("/images/(.*)");
  const websiteRoot = path.resolve("dist");
  await app.register(staticPlugin, {
    root: websiteRoot,
    serve: config.serveWebsite ?? false,
    dotfiles: "ignore",
    // Keep the onRequest "private, no-store" for HTML and other files; only
    // content-hashed build files and images get the vercel.json cache policy.
    cacheControl: false,
    setHeaders: (reply, filePath) => {
      const file = path.relative(websiteRoot, filePath).split(path.sep);
      // Vite names build files name-<8-char base64url hash>.ext; anything
      // else under /assets (site.css, logo.svg) must not become immutable.
      if (
        file.length === 2 &&
        file[0] === "assets" &&
        /-[\w-]{8}\.[a-z0-9]+$/.test(file[1])
      )
        reply.header("Cache-Control", assetCachePolicy);
      else if (file[0] === "images")
        reply.header("Cache-Control", imageCachePolicy);
    },
  });
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser(
    "application/json",
    { parseAs: "buffer" },
    (request, body, done) => {
      request.rawBody = body;
      try {
        done(null, JSON.parse(body.toString()));
      } catch {
        done(Object.assign(new Error("Invalid JSON."), { statusCode: 400 }));
      }
    },
  );
  app.addHook("onRequest", async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    reply.header("Referrer-Policy", "no-referrer");
    if (config.production)
      for (const { key, value } of websiteHeaders) reply.header(key, value);
    if (
      request.url.startsWith("/api/") &&
      request.headers["sec-fetch-site"] === "cross-site" &&
      request.url !== "/api/stripe/webhook"
    )
      fail(403, "Cross-site requests are not allowed.");
  });
  // Operational log: what failed and where, never request bodies, cookies,
  // query strings or database row details.
  const report = (event, details = {}) => {
    if (!(config.logErrors ?? config.production)) return;
    const { error, ...rest } = details;
    writeError(
      JSON.stringify({
        level: "error",
        event,
        ...rest,
        ...(error
          ? {
              name: [
                "Error",
                "TypeError",
                "AbortError",
                "TimeoutError",
              ].includes(error.name)
                ? error.name
                : "ProviderError",
              code: [
                "40P01",
                "40001",
                "55P03",
                "57014",
                "23505",
                "ECONNRESET",
                "ECONNREFUSED",
                "ETIMEDOUT",
              ].includes(error.code)
                ? error.code
                : undefined,
            }
          : {}),
      }),
    );
  };
  app.setErrorHandler((error, request, reply) => {
    const busy = ["55P03", "57014", "40P01", "40001"].includes(error.code);
    const paymentProviderError = String(error.type ?? "").startsWith("Stripe");
    const status = busy
      ? 503
      : paymentProviderError
        ? 503
        : error.name === "ZodError"
          ? 400
          : (error.statusCode ?? (error.code === "23505" ? 409 : 500));
    if (status >= 500)
      report("request-failed", {
        method: request.method,
        route: request.routeOptions?.url ?? "unmatched",
        status,
        error,
      });
    if (busy) reply.header("Retry-After", "2");
    reply.code(status).send({
      error: busy
        ? "This account or service is busy. Please try again shortly."
        : status >= 500
          ? "The service could not complete this request. Please try again."
          : error.name === "ZodError"
            ? error.issues
                .map((i) => `${i.path.join(".")}: ${i.message}`)
                .join("; ")
            : error.code === "23505"
              ? "That record already exists."
              : error.message,
    });
  });
  const sendNotice =
    noticeOverride ??
    (async (email, subject, text, idempotencyKey) => {
      if (config.devMail) return;
      if (!config.mailKey || !config.mailFrom)
        fail(503, "Account email delivery is not configured.");
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.mailKey}`,
          "Content-Type": "application/json",
          ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
        },
        body: JSON.stringify({
          from: config.mailFrom,
          to: [email],
          subject,
          text,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok)
        fail(
          503,
          "Account email could not be delivered. Please try again later.",
        );
    });
  const sendMail =
    mailOverride ??
    ((email, purpose, url) =>
      sendNotice(
        email,
        purpose === "verify"
          ? "Verify your JATHLETEB account"
          : "Reset your JATHLETEB password",
        `${purpose === "verify" ? "Verify your email" : "Reset your password"} using this link (expires in 30 minutes):\n${url}\n\nIf you did not request this, ignore this email.`,
      ));
  await authRoutes(app, { db, config, sendMail, report });
  app.addHook("onResponse", async (request, reply) => {
    if (
      request.user?.role === "coach" &&
      request.url.startsWith("/api/admin/") &&
      !["GET", "HEAD"].includes(request.method) &&
      reply.statusCode < 400
    )
      await db.query(
        "INSERT INTO coach_audit(user_id,action,route) VALUES($1,$2,$3)",
        [request.user.id, request.method, request.routeOptions.url],
      );
  });
  await learningRoutes(app, { db, config });
  await adminRoutes(app, { db, config: { ...config, mediaMaxMb } });
  await mediaRoutes(app, { db, config: { ...config, mediaMaxMb } });
  const stripe =
    stripeOverride ??
    (config.stripeKey
      ? new Stripe(config.stripeKey, { timeout: 10000, maxNetworkRetries: 1 })
      : null);
  const confirmations = confirmationWorker(db, config, sendNotice, report);
  app.decorate("purchaseConfirmations", confirmations);
  app.addHook("onClose", async () => {
    await confirmations.stop();
  });
  await paymentRoutes(app, { db, config, stripe, confirmations });
  await coachingRoutes(app, { db, config, stripe });
  await accountRoutes(app, { db, stripe });
  await planReviewRoutes(app, { db, config, stripe, sendNotice });
  await trialRoutes(app);
  await assistantGuideRoutes(app, { db });
  await supportRoutes(app, { db });
  await progressRoutes(app, { db });
  if (config.serveWebsite) {
    // A second sendFile() inside the static plugin's not-found handler nests
    // response thenables and accumulates close listeners. Send built HTML
    // directly, with a terminal fallback when the website has not been built.
    const [notFoundPage, learningPage] = await Promise.all(
      ["404.html", "learn/index.html"].map(async (filename) => {
        try {
          return await readFile(path.resolve("dist", filename), "utf8");
        } catch (error) {
          if (error.code === "ENOENT") return null;
          throw error;
        }
      }),
    );
    for (const policy of ["terms", "privacy", "copyright"])
      app.get(`/${policy}`, async (_request, reply) =>
        reply.sendFile(`${policy}/index.html`),
      );
    app.setNotFoundHandler(async (request, reply) => {
      const learning = ["GET", "HEAD"].includes(request.method)
        ? learningRoute(request.url)
        : null;
      if (learning === "file")
        return reply
          .code(404)
          .type("text/plain; charset=utf-8")
          .send(request.method === "HEAD" ? undefined : "Not found.");
      if (learning)
        return learningPage
          ? reply
              // Unknown pages still load the app so its not-found view shows.
              .code(learning === "page" ? 200 : 404)
              .type("text/html; charset=utf-8")
              .header("Content-Length", Buffer.byteLength(learningPage))
              .send(request.method === "HEAD" ? undefined : learningPage)
          : reply
              .code(503)
              .send({ error: "The learning website is not built yet." });
      if (request.url.startsWith("/api/"))
        return reply.code(404).send({ error: "Route not found." });
      const body =
        notFoundPage ??
        '<!doctype html><html lang="en"><title>Page not found</title><h1>Page not found</h1></html>';
      return reply
        .code(404)
        .type("text/html; charset=utf-8")
        .header("Content-Length", Buffer.byteLength(body))
        .send(request.method === "HEAD" ? undefined : body);
    });
  }
  app.get("/api/health", async () => {
    await db.query("SELECT 1");
    return {
      ok: true,
      mode: config.production ? "production" : "local-preview",
      payments: stripe
        ? /^(sk|rk)_live_/.test(config.stripeKey ?? "")
          ? "live-enabled"
          : "test-configured"
        : "not-connected",
    };
  });
  return app;
}
