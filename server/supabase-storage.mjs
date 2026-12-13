import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { fail } from "./security.mjs";

export function createSupabaseStorage(config, fetchStorage = fetch) {
  const values = [
    config.supabaseUrl,
    config.supabaseServiceKey,
    config.supabaseBucket,
  ];
  if (!values.some(Boolean)) return null;
  if (!values.every(Boolean))
    throw new Error(
      "Supabase storage requires URL, server key and private bucket.",
    );
  const url = new URL(config.supabaseUrl);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw new Error("Supabase storage URL must be an HTTPS origin.");
  if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(config.supabaseBucket))
    throw new Error("Invalid Supabase private bucket name.");
  const root = `${url.origin}/storage/v1`,
    bucket = config.supabaseBucket;
  const headers = {
    apikey: config.supabaseServiceKey,
    Authorization: `Bearer ${config.supabaseServiceKey}`,
  };
  const key = (filename) => {
    if (!/^[0-9a-f-]{36}$/.test(filename))
      throw new Error("Invalid private media object name.");
    return `${encodeURIComponent(bucket)}/${encodeURIComponent(filename)}`;
  };
  async function request(resource, options = {}) {
    try {
      return await fetchStorage(root + resource, {
        ...options,
        headers: { ...headers, ...options.headers },
        redirect: "error",
        signal: options.signal ?? AbortSignal.timeout(300000),
      });
    } catch {
      fail(503, "Private lesson storage is unavailable. Please try again.");
    }
  }
  async function privateBucket() {
    const result = await request(`/bucket/${encodeURIComponent(bucket)}`);
    if (!result.ok) {
      await result.body?.cancel();
      fail(503, "Private lesson storage is unavailable.");
    }
    const info = await result.json().catch(() => null);
    if (info?.id !== bucket || info.public !== false)
      fail(503, "Lesson storage must use the configured private bucket.");
  }
  return {
    async upload(filename, filePath, mime, size) {
      await privateBucket();
      const stream = createReadStream(filePath);
      try {
        const response = await request(`/object/${key(filename)}`, {
          method: "POST",
          headers: {
            "Content-Type": mime,
            "Content-Length": String(size),
            "x-upsert": "false",
          },
          body: stream,
          duplex: "half",
        });
        if (!response.ok)
          fail(503, "The lesson upload could not be stored. Please try again.");
        await response.body?.cancel();
      } finally {
        stream.destroy();
      }
    },
    async remove(filename) {
      key(filename);
      const response = await request(`/object/${encodeURIComponent(bucket)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prefixes: [filename] }),
      });
      if (!response.ok)
        fail(503, "Private upload cleanup could not be confirmed.");
      await response.body?.cancel();
    },
    async send(filename, requestClient, reply) {
      await privateBucket();
      const range = requestClient.headers.range;
      if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range))
        return reply.code(416).send();
      const controller = new AbortController();
      const closed = () => {
        if (!reply.raw.writableFinished) controller.abort();
      };
      reply.raw.once("close", closed);
      try {
        const response = await request(
          `/object/authenticated/${key(filename)}`,
          {
            method: requestClient.method === "HEAD" ? "HEAD" : "GET",
            headers: {
              ...(range ? { Range: range } : {}),
              "Accept-Encoding": "identity",
            },
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(300000),
            ]),
          },
        );
        if (![200, 206, 416].includes(response.status)) {
          await response.body?.cancel();
          fail(
            response.status === 404 ? 404 : 503,
            "The lesson file could not be loaded.",
          );
        }
        reply.code(response.status);
        for (const header of [
          "content-length",
          "content-range",
          "accept-ranges",
        ])
          // We discard the provider's error body, so its length is invalid.
          if (
            response.headers.has(header) &&
            !(response.status === 416 && header === "content-length")
          )
            reply.header(header, response.headers.get(header));
        if (requestClient.method === "HEAD" || response.status === 416) {
          await response.body?.cancel();
          reply.raw.removeListener("close", closed);
          return reply.send();
        }
        // No public/signed URL leaves the API. Existing session, enrolment and
        // playback-grant checks run before every upstream range request.
        return reply.send(Readable.fromWeb(response.body));
      } catch (error) {
        reply.raw.removeListener("close", closed);
        throw error;
      }
    },
  };
}
