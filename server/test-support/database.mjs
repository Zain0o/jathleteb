import { randomUUID } from "node:crypto";
import { openDatabase } from "../db.mjs";

// Only an explicit disposable test service is used. Never read DATABASE_URL or
// .env files, and never reuse an application's schema or records.
export async function openTestDatabase() {
  const url = process.env.PLATFORM_TEST_DATABASE_URL;
  if (!url) return openDatabase({ directory: "memory://" });
  const parsed = new URL(url);
  if (
    !["postgres:", "postgresql:"].includes(parsed.protocol) ||
    !["127.0.0.1", "localhost", "postgres"].includes(parsed.hostname) ||
    parsed.search ||
    parsed.hash
  )
    throw new Error(
      "PLATFORM_TEST_DATABASE_URL must name a disposable local PostgreSQL service without query parameters or fragments.",
    );
  const schema = `platform_test_${randomUUID().replaceAll("-", "")}`;
  const db = await openDatabase({ url, schema });
  let closing;
  return {
    ...db,
    close() {
      closing ??= (async () => {
        try {
          await db.query(`DROP SCHEMA "${schema}" CASCADE`);
        } finally {
          await db.close();
        }
      })();
      return closing;
    },
  };
}
