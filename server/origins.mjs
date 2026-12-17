// The Vercel site proxies /api/* to the Render API, so browser POSTs arrive
// with the Vercel Origin header instead of APP_ORIGIN. Extra origins are
// opt-in through ALLOWED_ORIGINS and must be exact origins: wildcards, paths,
// trailing slashes and non-origin URLs are rejected.
export function parseAllowedOrigins(value, { production = false } = {}) {
  if (value === undefined || value === null) return [];
  if (typeof value !== "string")
    throw new Error(
      "ALLOWED_ORIGINS must be a comma-separated list of exact origins.",
    );
  const origins = [];
  for (const raw of value.split(",")) {
    const entry = raw.trim();
    if (!entry) continue;
    if (entry.includes("*"))
      throw new Error(
        `ALLOWED_ORIGINS entry "${entry}" must not contain wildcards.`,
      );
    let parsed;
    try {
      parsed = new URL(entry);
    } catch {
      parsed = null;
    }
    if (!parsed)
      throw new Error(
        `ALLOWED_ORIGINS entry "${entry}" is not a valid origin.`,
      );
    if (parsed.origin !== entry)
      throw new Error(
        `ALLOWED_ORIGINS entry "${entry}" must be an exact origin without a path, trailing slash, query or fragment.`,
      );
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
      throw new Error(
        `ALLOWED_ORIGINS entry "${entry}" must use HTTP or HTTPS.`,
      );
    if (production && parsed.protocol !== "https:")
      throw new Error(
        `ALLOWED_ORIGINS entry "${entry}" must use HTTPS in production.`,
      );
    if (!origins.includes(entry)) origins.push(entry);
  }
  return origins;
}
