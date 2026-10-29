import { randomUUID } from "node:crypto";
import { mkdir, open, unlink } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { fail } from "./security.mjs";

export async function mediaRoutes(app, { db, config }) {
  await mkdir(config.mediaDirectory, { recursive: true, mode: 0o700 });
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
          fail(413, "File is too large. Maximum 500 MB.");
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
        await db.query(
          "INSERT INTO media(id,filename,original_name,mime,size) VALUES($1,$2,$3,$4,$5)",
          [id, filename, name, mime, stat.size],
        );
        reply.code(201);
        return { id, original_name: name, mime, size: stat.size };
      } catch (error) {
        await handle?.close().catch(() => {});
        await unlink(target).catch(() => {});
        throw error;
      }
    },
  );
  app.get(
    "/api/media/:id",
    { preHandler: app.requireUser },
    async (request, reply) => {
      const media = (
        await db.query("SELECT * FROM media WHERE id=$1", [request.params.id])
      ).rows[0];
      if (!media) fail(404, "File not found.");
      if (request.user.role !== "coach") {
        const access = (
          await db.query(
            "SELECT 1 FROM lessons l JOIN courses c ON c.id=l.course_id JOIN enrolments e ON e.course_id=c.id WHERE (l.video_id=$1 OR l.resource_id=$1) AND e.user_id=$2 AND e.active AND c.published LIMIT 1",
            [media.id, request.user.id],
          )
        ).rows[0];
        if (!access)
          fail(403, "An active course enrolment is required for this file.");
      }
      reply
        .header("Content-Type", media.mime)
        .header("Cache-Control", "private, no-store")
        .header(
          "Content-Disposition",
          `${media.mime === "application/pdf" ? "attachment" : "inline"}; filename="${media.original_name.replace(/[^\x20-\x7E]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(media.original_name).replace(/['()]/g, (c) => "%" + c.charCodeAt(0).toString(16))}`,
        )
        .header("X-Content-Type-Options", "nosniff");
      return reply.sendFile(media.filename, config.mediaDirectory, {
        cacheControl: false,
      });
    },
  );
}
