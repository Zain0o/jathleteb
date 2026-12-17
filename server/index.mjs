import path from "node:path";
import { openDatabase } from "./db.mjs";
import { buildApp } from "./app.mjs";
import { parseAllowedOrigins } from "./origins.mjs";
import { seedCourses } from "./seed.mjs";
const production = process.env.NODE_ENV === "production";
const origin = process.env.APP_ORIGIN ?? "http://127.0.0.1:5173";
const parsed = new URL(origin);
if (parsed.origin !== origin)
  throw new Error(
    "APP_ORIGIN must be an origin without a trailing slash or path.",
  );
const allowedOrigins = parseAllowedOrigins(process.env.APP_ALLOWED_ORIGINS);
if (
  production &&
  (parsed.protocol !== "https:" ||
    !process.env.DATABASE_URL ||
    !process.env.RESEND_API_KEY ||
    !process.env.MAIL_FROM)
)
  throw new Error(
    "Production requires HTTPS APP_ORIGIN, PostgreSQL and account email delivery.",
  );
const stripeKey = process.env.STRIPE_SECRET_KEY;
if (stripeKey && !/^(sk|rk)_(test|live)_/.test(stripeKey))
  throw new Error("Use a Stripe server-side test or restricted test key.");
if (
  stripeKey &&
  /^(sk|rk)_live_/.test(stripeKey) &&
  (!production || process.env.ALLOW_LIVE_PAYMENTS !== "1")
)
  throw new Error("Live payments are disabled. Use a Stripe test key.");
const config = {
  production,
  origin,
  allowedOrigins,
  serveWebsite: process.env.SERVE_WEBSITE === "1",
  trustCloudflareIp: process.env.TRUST_CLOUDFLARE_IP === "1",
  trustedProxy: process.env.TRUSTED_PROXY_CIDR
    ? process.env.TRUSTED_PROXY_CIDR.split(",")
        .map((value) => value.trim())
        .filter(Boolean)
    : false,
  devMail: !production && ["localhost", "127.0.0.1"].includes(parsed.hostname),
  mediaDirectory: path.resolve(
    process.env.MEDIA_DIRECTORY ?? ".platform-data/media",
  ),
  // Match the storage provider's per-file limit (50 MB on Supabase's free
  // plan) so an oversized upload is refused at once, not after it finishes.
  mediaMaxMb: Number(process.env.MEDIA_MAX_MB?.trim() || 500),
  stripeKey: process.env.STRIPE_SECRET_KEY,
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  coachingMonthlyPriceId: process.env.COACHING_MONTHLY_PRICE_ID,
  coachingFourWeekPriceId: process.env.COACHING_FOUR_WEEK_PRICE_ID,
  coachingTwelveWeekPriceId: process.env.COACHING_TWELVE_WEEK_PRICE_ID,
  // Test-mode course Prices, keyed by course product. Live checkout keeps
  // using the Price stored on the course row.
  coursePriceIds: {
    programme: process.env.COURSE_PRICE_ID_PROGRAMME,
    routine: process.env.COURSE_PRICE_ID_ROUTINE,
    customised: process.env.COURSE_PRICE_ID_CUSTOM,
  },
  // Legacy: new monthly subscriptions stay off unless explicitly re-enabled.
  coachingMonthlySales: process.env.COACHING_MONTHLY_SALES === "1",
  coachingCapacity: process.env.COACHING_CAPACITY
    ? Number(process.env.COACHING_CAPACITY)
    : 25,
  coachingWhatsappUrl: process.env.COACHING_WHATSAPP_URL,
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  supabaseBucket: process.env.SUPABASE_MEDIA_BUCKET,
  mailKey: process.env.RESEND_API_KEY,
  mailFrom: process.env.MAIL_FROM,
  groqKey: process.env.GROQ_API_KEY,
  aiFreeTierVerified: process.env.AI_FREE_TIER_VERIFIED === "1",
  aiDataSettingsVerified: process.env.AI_DATA_SETTINGS_VERIFIED === "1",
  coachMfaRequired: production,
  coachMfaKey: process.env.COACH_MFA_KEY,
};
const db = await openDatabase({
  url: process.env.DATABASE_URL,
  schema: process.env.DATABASE_SCHEMA,
});
await db.query("DELETE FROM sessions WHERE expires_at<now()");
await db.query("DELETE FROM account_tokens WHERE expires_at<now()");
if (!production || process.env.SEED_SAMPLE_COURSES === "1")
  await seedCourses(db);
const app = await buildApp({ db, config });
await app.listen({
  host: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.API_PORT ?? 3001),
});
if (!config.devMail) app.purchaseConfirmations.start();
console.log(
  `JATHLETEB API listening on ${app.server.address().port}. ${production ? "Production" : "Local sample workspace; no live sales."}`,
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, async () => {
    await app.close();
    await db.close();
    process.exit(0);
  });
