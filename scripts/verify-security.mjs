import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const config = JSON.parse(await fs.readFile("vercel.json", "utf8"));
const headers = new Map(
  config.headers
    .find((rule) => rule.source === "/(.*)")
    .headers.map((header) => [header.key.toLowerCase(), header.value]),
);
const csp = new Map(
  headers
    .get("content-security-policy")
    .split(";")
    .map((part) => {
      const [name, ...sources] = part.trim().split(/\s+/);
      return [name, sources];
    }),
);
for (const directive of [
  "default-src",
  "object-src",
  "base-uri",
  "frame-ancestors",
  "form-action",
  "script-src-attr",
  "worker-src",
]) {
  assert.deepEqual(
    csp.get(directive),
    ["'none'"],
    `${directive} must reject content`,
  );
}
for (const directive of [
  "script-src",
  "style-src",
  "font-src",
  "img-src",
  "connect-src",
  "media-src",
]) {
  assert.deepEqual(
    csp.get(directive),
    ["'self'"],
    `${directive} must stay same-origin`,
  );
}
assert.ok(!headers.get("content-security-policy").includes("unsafe-eval"));
assert.equal(headers.get("x-frame-options"), "DENY");
assert.equal(headers.get("x-content-type-options"), "nosniff");
assert.deepEqual(csp.get("style-src-attr"), ["'unsafe-inline'"]);
assert.equal(headers.get("referrer-policy"), "no-referrer");
assert.equal(headers.get("cross-origin-opener-policy"), "same-origin");
assert.equal(headers.get("cross-origin-resource-policy"), "same-origin");
for (const feature of ["camera", "microphone", "geolocation"]) {
  assert.ok(headers.get("permissions-policy").includes(`${feature}=()`));
}

async function files(dir) {
  return (
    await Promise.all(
      (await fs.readdir(dir, { withFileTypes: true })).map((entry) => {
        const name = path.join(dir, entry.name);
        return entry.isDirectory() ? files(name) : name;
      }),
    )
  ).flat();
}
const output = await files("dist");
for (const name of output) {
  assert.ok(
    !/\.(map|pem|key|tsx?|md)$/.test(name),
    `Private/source artifact in production: ${name}`,
  );
  assert.ok(
    !/(^|\/)(\.git|\.env[^/]*|research|accumulated|node_modules)(\/|$)/.test(
      name,
    ),
    `Private path in production: ${name}`,
  );
  if (/\.(js|html)$/.test(name)) {
    const text = await fs.readFile(name, "utf8");
    assert.ok(
      !/\b(?:gh[pousr]_[A-Za-z0-9_]{30,}|sb_secret_[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|sk_(?:live|test)_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9_-]{20,})\b|-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/.test(
        text,
      ),
      `Credential-like data in ${name}`,
    );
  }
  if (/\.(js|html|json|css|svg|txt|xml)$/.test(name)) {
    const text = await fs.readFile(name, "utf8");
    assert.ok(
      !/https?:\/\/(?:chat\.whatsapp\.com|wa\.me|api\.whatsapp\.com)\//i.test(
        text,
      ),
      `Private WhatsApp destination in public artifact: ${name}`,
    );
    assert.ok(
      ![
        "COACHING_WHATSAPP_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
        "DATABASE_URL",
        "RESEND_API_KEY",
        "COACH_MFA_KEY",
      ].some((key) => text.includes(key)),
      `Server-only configuration in public artifact: ${name}`,
    );
  }
  if (/\.(?:png|jpe?g|webp|avif|gif)$/i.test(name)) {
    const metadata = await sharp(name).metadata();
    assert.ok(
      !metadata.exif && !metadata.xmp && !metadata.iptc,
      `Location-capable metadata in ${name}`,
    );
  }
}
for (const name of output.filter((name) => name.endsWith(".html"))) {
  const html = await fs.readFile(name, "utf8");
  assert.ok(!/<style\b/i.test(html), `${name} must use external stylesheets`);
  assert.match(html, /<link[^>]*rel="stylesheet"[^>]*href="\/assets\//);
  for (const script of html.matchAll(
    /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
  )) {
    assert.ok(
      /\bsrc="\/assets\//.test(script[1]) ||
        /\btype="application\/ld\+json"/.test(script[1]),
      `Executable inline script in ${name}`,
    );
  }
}
console.log(
  `Security checks passed: restrictive headers, ${output.length} public files, no source maps or image location metadata.`,
);
