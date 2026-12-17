// Issue #151: the Vercel site proxies /api/* to the Render API, so browser
// POSTs arrive with the Vercel Origin header instead of APP_ORIGIN. Extra
// origins are opt-in through APP_ALLOWED_ORIGINS and must be exact HTTPS
// origins: wildcards, paths and insecure origins are rejected.
export function parseAllowedOrigins(value) {
  if (value === undefined || value === null) return [];
  const origins = [];
  for (const raw of String(value).split(",")) {
    const entry = raw.trim();
    if (!entry) continue;
    let parsed;
    try {
      parsed = new URL(entry);
    } catch {
      parsed = null;
    }
    if (
      !parsed ||
      entry.includes("*") ||
      parsed.protocol !== "https:" ||
      parsed.origin !== entry
    )
      throw new Error(
        "APP_ALLOWED_ORIGINS must list exact HTTPS origins without paths or trailing slashes.",
      );
    if (!origins.includes(parsed.origin)) origins.push(parsed.origin);
  }
  return origins;
}
