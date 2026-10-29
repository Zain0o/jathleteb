import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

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
  return db;
}
