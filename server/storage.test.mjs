import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createSupabaseStorage } from "./supabase-storage.mjs";
const config = {
  supabaseUrl: "https://project.supabase.co",
  supabaseServiceKey: "server-only-fixture-key",
  supabaseBucket: "lessons",
};
const id = "12345678-1234-1234-1234-123456789abc";
test("Supabase storage configuration is complete and HTTPS only", () => {
  assert.equal(createSupabaseStorage({}), null);
  for (const change of [
    { supabaseServiceKey: "" },
    { supabaseUrl: "http://example.test" },
    { supabaseUrl: "https://user:password@example.test" },
    { supabaseUrl: "https://example.test/path" },
    { supabaseBucket: "../public" },
  ])
    assert.throws(() => createSupabaseStorage({ ...config, ...change }));
});
test("private uploads stream only to the configured bucket without overwriting", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-storage-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const target = path.join(directory, "fixture.pdf");
  await writeFile(target, "%PDF-fixture");
  let uploaded = false;
  const storage = createSupabaseStorage(config, async (url, options) => {
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.apikey, config.supabaseServiceKey);
    if (url.endsWith("/bucket/lessons"))
      return Response.json({ id: "lessons", public: false });
    assert.equal(
      url,
      `https://project.supabase.co/storage/v1/object/lessons/${id}`,
    );
    assert.equal(options.method, "POST");
    assert.equal(options.headers["x-upsert"], "false");
    assert.equal(options.headers["Content-Type"], "application/pdf");
    let body = "";
    for await (const chunk of options.body) body += chunk;
    assert.equal(body, "%PDF-fixture");
    uploaded = true;
    return Response.json({ Key: "fixture" });
  });
  await storage.upload(id, target, "application/pdf", 12);
  assert.ok(uploaded);
});
test("public buckets and provider errors fail closed without exposing credentials", async () => {
  for (const provider of [
    async () => Response.json({ id: "lessons", public: true }),
    async () => new Response("invalid storage metadata"),
    async () => new Response("private key details", { status: 500 }),
    async () => {
      throw Error(config.supabaseServiceKey);
    },
  ]) {
    const storage = createSupabaseStorage(config, provider);
    await assert.rejects(
      storage.upload(id, "/does-not-exist", "application/pdf", 12),
      (error) =>
        error.statusCode === 503 &&
        !error.message.includes(config.supabaseServiceKey),
    );
  }
});
test("range and HEAD delivery stay server-side and forward no provider credentials or cache headers", async () => {
  const calls = [];
  const storage = createSupabaseStorage(config, async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith("/bucket/lessons"))
      return Response.json({ id: "lessons", public: false });
    if (options.headers.Range === "bytes=15-")
      return new Response("private error", {
        status: 416,
        headers: { "Content-Length": "13", "Content-Range": "bytes */12" },
      });
    return new Response(options.method === "HEAD" ? null : "data", {
      status: 206,
      headers: {
        "Content-Range": "bytes 0-3/12",
        "Content-Length": "4",
        "Accept-Ranges": "bytes",
        "Cache-Control": "public, max-age=3600",
        "Set-Cookie": "secret=true",
      },
    });
  });
  for (const [method, range] of [
    ["GET", "bytes=15-"],
    ["GET", "bytes=0-3"],
    ["HEAD", "bytes=0-3"],
  ]) {
    const { EventEmitter } = await import("node:events");
    const reply = {
      raw: new EventEmitter(),
      headers: {},
      code(n) {
        this.status = n;
        return this;
      },
      header(k, v) {
        this.headers[k] = v;
        return this;
      },
      send(body) {
        this.body = body;
        return this;
      },
    };
    await storage.send(id, { method, headers: { range } }, reply);
    if (range === "bytes=15-") {
      assert.equal(reply.status, 416);
      assert.equal(reply.headers["content-range"], "bytes */12");
      assert.equal(reply.headers["content-length"], undefined);
      assert.equal(reply.body, undefined);
      continue;
    }
    assert.equal(reply.status, 206);
    assert.equal(reply.headers["content-range"], "bytes 0-3/12");
    assert.equal(reply.headers["set-cookie"], undefined);
    assert.equal(reply.headers["cache-control"], undefined);
    if (method === "GET") {
      let bytes = "";
      for await (const chunk of reply.body) bytes += chunk;
      assert.equal(bytes, "data");
    } else assert.equal(reply.body, undefined);
  }
  assert.equal(calls.at(-1).options.headers.Range, "bytes=0-3");
  assert.ok(calls.at(-1).url.includes("/object/authenticated/lessons/"));
});
