import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { migrateCoachingAccess } from "./migrations/0002-coaching-access.mjs";
import { migrateVideoPlayback } from "./migrations/0003-video-playback.mjs";
import { migrateProgressReset } from "./migrations/0004-progress-reset.mjs";
import { migrateAccountDeletion } from "./migrations/0005-account-deletion.mjs";
import { migratePurchaseConsent } from "./migrations/0006-purchase-consent.mjs";
import { migratePurchaseConfirmation } from "./migrations/0007-purchase-confirmation.mjs";
import { migrateCoachMfa } from "./migrations/0008-coach-mfa.mjs";
import { migrateSessionFamilies } from "./migrations/0009-session-families.mjs";
import { migrateSkillCreatedAt } from "./migrations/0010-skill-created-at.mjs";

import { migratePlanReviews } from "./migrations/0011-plan-reviews.mjs";
import { migrateProgrammeCatalogue } from "./migrations/0012-programme-catalogue.mjs";
import { migrateProducts } from "./migrations/0013-products.mjs";
import { migrateCoachingBlocks } from "./migrations/0014-coaching-blocks.mjs";
import { migratePlanVersions } from "./migrations/0015-plan-versions.mjs";
import { migrateSupportRequests } from "./migrations/0016-support-requests.mjs";
import { migrateProgrammeSwaps } from "./migrations/0017-programme-swaps.mjs";
import { migrateExerciseVideos } from "./migrations/0018-exercise-videos.mjs";
import { migrateRepeatAndRetest } from "./migrations/0019-repeat-and-retest.mjs";
import { migrateOrderPaidAt } from "./migrations/0020-order-paid-at.mjs";

export async function openDatabase({
  url,
  directory = ".platform-data/postgres",
  schema = "jathleteb_private",
} = {}) {
  if (!url && directory !== "memory://")
    await mkdir(path.dirname(path.resolve(directory)), {
      recursive: true,
      mode: 0o700,
    });
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(schema))
    throw new Error("Invalid database schema.");
  if (url && new URL(url).searchParams.has("options"))
    throw new Error(
      "Configure the database schema separately from connection options.",
    );
  const client = url
    ? new pg.Pool({
        connectionString: url,
        options: `-c search_path=${schema} -c lock_timeout=2000 -c statement_timeout=15000`,
        max: 10,
        connectionTimeoutMillis: 10000,
      })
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
  const initialSchema = await readFile(
    new URL("./schema.sql", import.meta.url),
    "utf8",
  );
  // Idempotent initial migration. Subsequent schema changes require versioned migrations.
  if (url) {
    await client.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
    await client.query(`REVOKE ALL ON SCHEMA "${schema}" FROM PUBLIC`);
    await client.query(initialSchema);
  } else await client.exec(initialSchema);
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
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0006-purchase-consent'",
        )
      ).rows[0]
    ) {
      await migratePurchaseConsent(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0006-purchase-consent')",
      );
    }
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0007-purchase-confirmation'",
        )
      ).rows[0]
    ) {
      await migratePurchaseConfirmation(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0007-purchase-confirmation')",
      );
    }
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0008-coach-mfa'",
        )
      ).rows[0]
    ) {
      await migrateCoachMfa(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0008-coach-mfa')",
      );
    }
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0009-session-families'",
        )
      ).rows[0]
    ) {
      await migrateSessionFamilies(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0009-session-families')",
      );
    }
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0010-skill-created-at'",
        )
      ).rows[0]
    ) {
      await migrateSkillCreatedAt(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0010-skill-created-at')",
      );
    }
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0011-plan-reviews'",
        )
      ).rows[0]
    ) {
      await migratePlanReviews(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0011-plan-reviews')",
      );
    }
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0012-programme-catalogue'",
        )
      ).rows[0]
    ) {
      await migrateProgrammeCatalogue(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0012-programme-catalogue')",
      );
    }
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0013-products'",
        )
      ).rows[0]
    ) {
      await migrateProducts(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0013-products')",
      );
    }
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0014-coaching-blocks'",
        )
      ).rows[0]
    ) {
      await migrateCoachingBlocks(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0014-coaching-blocks')",
      );
    }
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0015-plan-versions'",
        )
      ).rows[0]
    ) {
      await migratePlanVersions(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0015-plan-versions')",
      );
    }
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0016-support-requests'",
        )
      ).rows[0]
    ) {
      await migrateSupportRequests(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0016-support-requests')",
      );
    }
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0017-programme-swaps'",
        )
      ).rows[0]
    ) {
      await migrateProgrammeSwaps(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0017-programme-swaps')",
      );
    }
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0018-exercise-videos'",
        )
      ).rows[0]
    ) {
      await migrateExerciseVideos(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0018-exercise-videos')",
      );
    }
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0019-repeat-and-retest'",
        )
      ).rows[0]
    ) {
      await migrateRepeatAndRetest(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0019-repeat-and-retest')",
      );
    }
    if (
      !(
        await tx.query(
          "SELECT 1 FROM schema_migrations WHERE version='0020-order-paid-at'",
        )
      ).rows[0]
    ) {
      await migrateOrderPaidAt(tx);
      await tx.query(
        "INSERT INTO schema_migrations(version) VALUES('0020-order-paid-at')",
      );
    }
  });
  return db;
}
