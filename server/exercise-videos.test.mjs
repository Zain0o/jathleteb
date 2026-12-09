import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openTestDatabase } from "./test-support/database.mjs";
import { buildApp } from "./app.mjs";
import { digest } from "./security.mjs";
import { programmes } from "./programmes.mjs";
import { exerciseVideoMap } from "./exercise-videos.mjs";
import { importExerciseVideos } from "./exercise-video-import.mjs";

const PROGRAMME = "beginner-3-day-bodyweight";
const fakeMp4 = (label) =>
  Buffer.concat([
    Buffer.from([0, 0, 0, 24]),
    Buffer.from("ftypisom"),
    Buffer.alloc(4),
    Buffer.from("isomiso2"),
    Buffer.from(label),
  ]);

test("exercise video map only names real exercises, once each", () => {
  const names = new Set(
    [...programmes.values()].flatMap((p) =>
      p.phases.flatMap((x) =>
        x.days.flatMap((d) =>
          d.sections.flatMap((s) => s.rows.map((r) => r.name)),
        ),
      ),
    ),
  );
  const seen = new Set();
  for (const [slug, video] of Object.entries(exerciseVideoMap)) {
    assert.match(slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    for (const exercise of video.exercises) {
      assert.ok(names.has(exercise), `${slug}: unknown exercise ${exercise}`);
      assert.ok(!seen.has(exercise), `${exercise} is mapped twice`);
      seen.add(exercise);
    }
  }
});

test("technique videos are private: import, enrolled-only playback, no public URL", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-vid-"));
  const sources = path.join(directory, "src");
  const media = path.join(directory, "media");
  await import("node:fs/promises").then((fs) => fs.mkdir(sources));
  const db = await openTestDatabase();
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: false,
    mediaDirectory: media,
    mediaMaxMb: 500,
  };
  const app = await buildApp({ db, config });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  // Three of the real slugs, plus a file that isn't in the map.
  for (const slug of ["pull-ups", "squats", "plank"])
    await writeFile(path.join(sources, `${slug}.mp4`), fakeMp4(slug));
  await writeFile(path.join(sources, "not-in-the-map.mp4"), fakeMp4("x"));
  await writeFile(
    path.join(sources, "burpees.mp4"),
    Buffer.from("not an mp4 at all"),
  );

  // A dry run writes nothing; a bad file is refused.
  await assert.rejects(
    importExerciseVideos({ db, config, directory: sources, dryRun: true }),
    /burpees.mp4 is not an MP4/,
  );
  await rm(path.join(sources, "burpees.mp4"));
  const dry = await importExerciseVideos({
    db,
    config,
    directory: sources,
    dryRun: true,
  });
  assert.deepEqual(dry.unmapped, ["not-in-the-map"]);
  assert.equal(
    (await db.query("SELECT count(*)::int n FROM exercise_videos")).rows[0].n,
    0,
  );
  const first = await importExerciseVideos({ db, config, directory: sources });
  assert.deepEqual(first.imported.sort(), ["plank", "pull-ups", "squats"]);
  assert.ok(first.missing.length > 40); // the other videos aren't in this folder
  const again = await importExerciseVideos({ db, config, directory: sources });
  assert.deepEqual(again.imported, []);
  assert.equal(again.unchanged.length, 3);
  assert.equal((await readdir(media)).length, 3); // nothing duplicated

  let ip = 0;
  async function actor(role) {
    const id = randomUUID(),
      token = randomUUID();
    if (role) {
      await db.query(
        "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,'Fixture','unused',$3,true)",
        [id, `${id}@example.test`, role],
      );
      await db.query(
        "INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES($1,$2,'fixture',now()+interval '1 day')",
        [digest(token), id],
      );
    }
    return {
      id,
      call: (url, method = "GET", payload) =>
        app.inject({
          url,
          method,
          payload,
          remoteAddress: `127.0.7.${++ip}`,
          headers: {
            origin: config.origin,
            ...(role
              ? { cookie: `jathleteb=${token}`, "x-csrf-token": "fixture" }
              : {}),
          },
        }),
    };
  }
  const owner = await actor("student"),
    stranger = await actor("student"),
    sampleUser = await actor("student"),
    coach = await actor("coach"),
    visitor = await actor();
  const course = (
    await db.query("SELECT id FROM courses WHERE programme_key=$1", [PROGRAMME])
  ).rows[0].id;
  await db.query(
    "UPDATE courses SET published=true,price_id='price_X' WHERE id=$1",
    [course],
  );
  await db.query(
    "INSERT INTO enrolments(user_id,course_id,source,active,session_id) VALUES($1,$2,'stripe',true,'cs_vid_owner')",
    [owner.id, course],
  );
  // A free sample enrolment must not unlock paid technique videos.
  await db.query(
    "INSERT INTO courses(id,title,level,description,image,published,sample) VALUES('free-sample','Free sample','beginner','A free sample course','/images/athlete.webp',true,true)",
  );
  await db.query(
    "INSERT INTO enrolments(user_id,course_id,source,active) VALUES($1,'free-sample','sample',true)",
    [sampleUser.id],
  );

  // The programme tells the owner which exercises have a video (media ids only).
  const body = (await owner.call(`/api/courses/${course}`)).json();
  assert.deepEqual(
    Object.keys(body.exerciseVideos).sort(),
    [
      "Bodyweight pull-ups",
      "Bodyweight squats",
      "Plank",
      "Pull-ups",
      "Squats",
      "Squats (every minute on the minute)",
      "Max pull-ups test",
    ]
      .filter((n) => body.exerciseVideos[n])
      .sort(),
  );
  assert.ok(body.exerciseVideos["Pull-ups"]);
  assert.ok(
    !("Burpees" in body.exerciseVideos),
    "no video was imported for burpees",
  );
  const mediaId = body.exerciseVideos["Pull-ups"];
  assert.doesNotMatch(JSON.stringify(body), /\.mp4|\/api\/media|filename/);

  // Nobody else gets the map or the file.
  assert.equal((await stranger.call(`/api/courses/${course}`)).statusCode, 403);
  const grant = (who) => who.call(`/api/media/${mediaId}/playback`, "POST", {});
  assert.equal((await grant(visitor)).statusCode, 401);
  assert.equal((await grant(stranger)).statusCode, 403);
  assert.equal((await grant(sampleUser)).statusCode, 403);
  assert.equal((await stranger.call(`/api/media/${mediaId}`)).statusCode, 403);
  assert.equal((await visitor.call(`/api/media/${mediaId}`)).statusCode, 401);
  // No public URL: the file is not served from anywhere without a session.
  for (const url of [
    `/media/${mediaId}`,
    `/media/${mediaId}.mp4`,
    `/${mediaId}`,
    "/api/media",
    "/pull-ups.mp4",
  ])
    assert.ok([401, 404].includes((await visitor.call(url)).statusCode), url);

  // The owner plays it through a playback lease; the lease is required.
  const lease = await grant(owner);
  assert.equal(lease.statusCode, 200, lease.body);
  const { url } = lease.json();
  assert.equal((await owner.call(`/api/media/${mediaId}`)).statusCode, 400); // no lease
  const played = await owner.call(url);
  assert.equal(played.statusCode, 200);
  assert.match(played.headers["cache-control"], /no-store/);
  assert.equal((await stranger.call(url)).statusCode, 403); // a copied URL doesn't work for others
  assert.equal((await visitor.call(url)).statusCode, 401);
  // Josh can always watch.
  assert.equal((await grant(coach)).statusCode, 200);

  // Losing the paid enrolment (refund/dispute) ends access.
  await db.query("UPDATE enrolments SET active=false WHERE user_id=$1", [
    owner.id,
  ]);
  assert.equal((await grant(owner)).statusCode, 403);
});
