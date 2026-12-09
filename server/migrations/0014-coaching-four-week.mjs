// Josh sells coaching as 4 weeks (£200) or 12 weeks (£500). Existing monthly
// orders keep their plan; only the allowed values grow.
export async function migrateCoachingFourWeek(db) {
  await db.query(
    "ALTER TABLE coaching_orders DROP CONSTRAINT coaching_orders_plan_check",
  );
  await db.query(
    "ALTER TABLE coaching_orders ADD CONSTRAINT coaching_orders_plan_check CHECK (plan IN ('monthly','twelve-week','four-week'))",
  );
}
