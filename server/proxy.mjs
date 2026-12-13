import { isIP } from "node:net";
import { normalizeIP } from "@fastify/rate-limit";

function normalizeIp(value) {
  if (typeof value !== "string" || value.includes("%")) return null;
  // Preserve the plugin defaults: IPv6 /64 buckets and mapped IPv4 folding.
  return isIP(value) ? normalizeIP(value) : null;
}

// Header syntax is not proof of provenance: opt-in requires a protected origin.
export function rateLimitIp(request, config) {
  if (config.trustCloudflareIp === true) {
    const cloudflareIp = normalizeIp(request.headers["cf-connecting-ip"]);
    if (cloudflareIp) return cloudflareIp;
  }
  const client = normalizeIp(request.ip);
  if (client) return client;
  const peer = request.raw.socket.remoteAddress;
  return normalizeIp(peer) ?? peer;
}
