import { isIP } from "node:net";

function normalizeIp(value) {
  if (typeof value !== "string" || value.includes("%")) return null;
  const version = isIP(value);
  if (version === 4) return value;
  if (version === 6) return new URL(`http://[${value}]/`).hostname.slice(1, -1);
  return null;
}

// Header syntax is not proof of provenance: opt-in requires a protected origin.
export function rateLimitIp(request, config) {
  if (config.trustCloudflareIp === true) {
    const cloudflareIp = normalizeIp(request.headers["cf-connecting-ip"]);
    if (cloudflareIp) return cloudflareIp;
  }
  return normalizeIp(request.ip) ?? request.raw.socket.remoteAddress;
}
