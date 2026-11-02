import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { migrateCoachingAccess } from "./migrations/0002-coaching-access.mjs";
import { migrateVideoPlayback } from "./migrations/0003-video-playback.mjs";
import { migrateProgressReset } from "./migrations/0004-progress-reset.mjs";
import { migrateAccountDeletion } from "./migrations/0005-account-deletion.mjs";

export async function openDatabase({
  url,
  directory = ".platform-data/postgres",
} = {}) {
  if (!url && directory !== "memory://")
    await mkdir(path.dirname(path.resolve(directory)), {
      recursive: true,
      mode: 0o700,
    });
  const client = url
    ? new pg.Pool({ connectionString: url })
    : new PGlite(directory);
  const db = {
    query: (text, values = []) => client.query(text, values),
    async transaction(fn) {
      if (!url)
        return client.transaction((tx) =>
          fn({ query: (text, values = []) => tx.query(text, values) }),
        );
      const connection = await client.connect();
      try {
        await connection.query("BEGIN");
        const value = await fn(connection);
        await connection.query("COMMIT");
        return value;
      } catch (error) {
        await connection.query("ROLLBACK");
        throw error;
      } finally {
        connection.release();
      }
    },
    close: () => (url ? client.end() : client.close()),
  };
  const schema = await readFile(
    new URL("./schema.sql", import.meta.url),
    "utf8",
  );
  // Idempotent initial migration. Subsequent schema changes require versioned migrations.
  if (url) await client.query(schema);
  else await client.exec(schema);
  await db.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations(version text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())",
  );
  await db.transaction(async (tx) => {
    await tx.query("LOCK TABLE schema_migrations IN EXCLUSIVE MODE");
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0002-coaching-access'",
        )
      ).rows[0]
    ) {
      await migrateCoachingAccess(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0002-coaching-access')",
      );
    }
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0003-video-playback'",
        )
      ).rows[0]
    ) {
      await migrateVideoPlayback(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0003-video-playback')",
      );
    }
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0004-progress-reset'",
        )
      ).rows[0]
    ) {
      await migrateProgressReset(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0004-progress-reset')",
      );
    }
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0005-account-deletion'",
        )
      ).rows[0]
    ) {
      await migrateAccountDeletion(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0005-account-deletion')",
      );
    }
  });
  return db;
}
