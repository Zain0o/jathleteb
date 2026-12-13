import { randomUUID } from "node:crypto";
import { mkdir, open, unlink } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { fail, token, digest } from "./security.mjs";
import { z } from "zod";
import { createSupabaseStorage } from "./supabase-storage.mjs";
import { canWatchExerciseVideos, isExerciseVideo } from "./exercise-videos.mjs";

export async function mediaRoutes(app, { db, config }) {
  const storage = createSupabaseStorage(config);
  app.decorateRequest("privateMedia", null);
  await mkdir(config.mediaDirectory, { recursive: true, mode: 0o700 });
  async function authorisedMedia(request) {
    const media = (
      await db.query("SELECT * FROM media WHERE id=$1", [request.params.id])
    ).rows[0];
    if (!media) fail(404, "File not found.");
    if (request.user.role !== "coach") {
      const access = (
        await db.query(
          "SELECT 1 FROM lessons l JOIN courses c ON c.id=l.course_id JOIN enrolments e ON e.course_id=c.id WHERE (l.video_id=$1 OR l.resource_id=$1) AND e.user_id=$2 AND e.active AND c.published AND (c.sample OR e.source='stripe') LIMIT 1",
          [media.id, request.user.id],
        )
      ).rows[0];
      if (
        !access &&
        !(
          (await isExerciseVideo(db, media.id)) &&
          (await canWatchExerciseVideos(db, request.user))
        )
      )
        fail(403, "An active course enrolment is required for this file.");
    }
    return media;
  }
  const grantBody = z
    .object({ playbackToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })
    .strict();
  app.post(
    "/api/media/:id/playback",
    {
      preHandler: app.requireUser,
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
    },
    async (request) => {
      z.object({}).strict().parse(request.body);
      const media = await authorisedMedia(request);
      if (!media.mime.startsWith("video/"))
        fail(400, "This file is not a lesson video.");
      const value = token();
      const lease = (
        await db.query(
          `INSERT INTO video_playback(user_id,session_hash,media_id,token_hash,expires_at) VALUES($1,$2,$3,$4,now()+interval '90 seconds')
      ON CONFLICT(user_id) DO UPDATE SET session_hash=EXCLUDED.session_hash,media_id=EXCLUDED.media_id,token_hash=EXCLUDED.token_hash,expires_at=EXCLUDED.expires_at
      WHERE video_playback.session_hash=EXCLUDED.session_hash OR video_playback.expires_at<=now() RETURNING user_id`,
          [
            request.user.id,
            request.session.token_hash,
            media.id,
            digest(value),
          ],
        )
      ).rows[0];
      if (!lease)
        fail(
          423,
          "A lesson is open on another device. Close it there or wait 90 seconds before trying again.",
        );
      return {
        url: `/api/media/${media.id}?playback=${value}`,
        playbackToken: value,
        watermark: `${request.user.name} · ${request.user.id.replace(/-/g, "").slice(0, 8)}`,
      };
    },
  );
  app.put(
    "/api/media/:id/playback",
    { preHandler: app.requireUser },
    async (request) => {
      const { playbackToken } = grantBody.parse(request.body);
      await authorisedMedia(request);
      const renewed = (
        await db.query(
          "UPDATE video_playback SET expires_at=now()+interval '90 seconds' WHERE user_id=$1 AND session_hash=$2 AND media_id=$3 AND token_hash=$4 AND expires_at>now() RETURNING user_id",
          [
            request.user.id,
            request.session.token_hash,
            request.params.id,
            digest(playbackToken),
          ],
        )
      ).rows[0];
      if (!renewed)
        fail(403, "This playback session has ended. Open the lesson again.");
      return { ok: true };
    },
  );
  app.delete(
    "/api/media/:id/playback",
    { preHandler: app.requireUser },
    async (request) => {
      const { playbackToken } = grantBody.parse(request.body);
      await db.query(
        "DELETE FROM video_playback WHERE user_id=$1 AND session_hash=$2 AND media_id=$3 AND token_hash=$4",
        [
          request.user.id,
          request.session.token_hash,
          request.params.id,
          digest(playbackToken),
        ],
      );
      return { ok: true };
    },
  );
  app.post(
    "/api/admin/media",
    { preHandler: app.requireCoach },
    async (request, reply) => {
      const file = await request.file();
      if (!file) fail(400, "Select a video or PDF.");
      const id = randomUUID();
      const filename = id;
      const target = path.join(config.mediaDirectory, filename);
      let handle;
      try {
        handle = await open(target, "wx", 0o600);
        await pipeline(file.file, handle.createWriteStream());
        if (file.file.truncated)
          fail(
            413,
            `That file is too large. The limit is ${config.mediaMaxMb} MB per file.`,
          );
        const check = await open(target, "r");
        const bytes = Buffer.alloc(16);
        const { bytesRead } = await check.read(bytes, 0, 16, 0);
        const stat = await check.stat();
        await check.close();
        const pdf = bytes.subarray(0, 5).toString() === "%PDF-";
        const mp4 =
          bytesRead >= 12 && bytes.subarray(4, 8).toString() === "ftyp";
        const webm = bytes
          .subarray(0, 4)
          .equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
        const mime = pdf
          ? "application/pdf"
          : mp4
            ? "video/mp4"
            : webm
              ? "video/webm"
              : null;
        if (!mime || mime !== file.mimetype)
          fail(400, "Only valid PDF, MP4 and WebM files are supported.");
        const name = path
          .basename(file.filename)
          .replace(/[\r\n"\\]/g, "_")
          .slice(0, 180);
        if (storage) await storage.upload(filename, target, mime, stat.size);
        await db.query(
          "INSERT INTO media(id,filename,original_name,mime,size) VALUES($1,$2,$3,$4,$5)",
          [id, filename, name, mime, stat.size],
        );
        if (storage) await unlink(target).catch(() => {});
        reply.code(201);
        return { id, original_name: name, mime, size: stat.size };
      } catch (error) {
        if (storage) await storage.remove(filename).catch(() => {});
        await handle?.close().catch(() => {});
        await unlink(target).catch(() => {});
        throw error;
      }
    },
  );
  app.get(
    "/api/media/:id",
    {
      preHandler: app.requireUser,
      // Count only a successful GET that is about to stream the PDF. Probes,
      // missing objects, failed range requests and storage errors are not opens.
      async onSend(request, reply, payload) {
        const media = request.privateMedia;
        if (!media || ![200, 206].includes(reply.statusCode)) return payload;
        if (
          request.method === "GET" &&
          request.user.role !== "coach" &&
          payload?.pipe &&
          media.mime === "application/pdf"
        ) {
          await db.query(
            `UPDATE enrolments e SET first_opened_at=now() FROM lessons l JOIN courses c ON c.id=l.course_id
             WHERE l.resource_id=$1 AND e.course_id=c.id AND e.user_id=$2 AND e.active AND e.source='stripe'
             AND c.product IN ('routine','programme') AND e.first_opened_at IS NULL`,
            [request.params.id, request.user.id],
          );
        }
        reply
          .header("Content-Type", media.mime)
          .header("Cache-Control", "private, no-store")
          .header(
            "Content-Disposition",
            `${media.mime === "application/pdf" ? "attachment" : "inline"}; filename="${media.original_name.replace(/[^\x20-\x7E]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(media.original_name).replace(/['()]/g, (c) => "%" + c.charCodeAt(0).toString(16))}`,
          )
          .header("X-Content-Type-Options", "nosniff");
        return payload;
      },
    },
    async (request, reply) => {
      const media = await authorisedMedia(request);
      if (media.mime.startsWith("video/")) {
        const { playback } = z
          .object({ playback: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })
          .parse(request.query);
        const lease = (
          await db.query(
            "SELECT 1 FROM video_playback WHERE user_id=$1 AND session_hash=$2 AND media_id=$3 AND token_hash=$4 AND expires_at>now()",
            [
              request.user.id,
              request.session.token_hash,
              media.id,
              digest(playback),
            ],
          )
        ).rows[0];
        if (!lease)
          fail(403, "This playback session has ended. Open the lesson again.");
      }
      request.privateMedia = media;
      if (storage) return storage.send(media.filename, request, reply);
      return reply.sendFile(media.filename, config.mediaDirectory, {
        cacheControl: false,
      });
    },
  );
}
