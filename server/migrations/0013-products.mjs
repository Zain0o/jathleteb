// Distinguishes the products Josh sells through course checkout, records which
// refund terms each order accepted, and when paid content was first opened or
// downloaded (Josh's refund terms end at that point). Adds unpublished drafts
// for the £25 weekly routines and the £50 customised plan; Josh adds Stripe
// Prices and PDFs in Coach Studio before publishing them.
export async function migrateProducts(db) {
  await db.query(
    "ALTER TABLE courses ADD COLUMN product text NOT NULL DEFAULT 'course' CHECK (product IN ('course','programme','routine','customised'))",
  );
  await db.query(
    "UPDATE courses SET product='programme' WHERE programme_key IS NOT NULL",
  );
  await db.query(
    "ALTER TABLE courses ADD CONSTRAINT programme_product CHECK ((product='programme') = (programme_key IS NOT NULL))",
  );
  // Only the original course type can be a free sample.
  await db.query(
    "ALTER TABLE courses ADD CONSTRAINT paid_products CHECK (product='course' OR NOT sample)",
  );
  // The customised plan is not tied to one level.
  await db.query("ALTER TABLE courses DROP CONSTRAINT courses_level_check");
  await db.query(
    "ALTER TABLE courses ADD CONSTRAINT courses_level_check CHECK (level IN ('beginner','intermediate','advanced','any'))",
  );
  await db.query("ALTER TABLE orders ADD COLUMN consent_kind text");
  await db.query(
    "ALTER TABLE enrolments ADD COLUMN first_opened_at timestamptz",
  );
  await db.query(
    "ALTER TABLE plan_reviews ADD COLUMN order_id text UNIQUE REFERENCES orders(id) ON DELETE SET NULL, ADD COLUMN downloaded_at timestamptz",
  );
  for (const [id, level, title, description] of [
    [
      "routine-beginner",
      "beginner",
      "Beginner weekly programme (PDF)",
      "Josh's 7-day beginner calisthenics routine as a PDF to download and follow at your own pace. No coaching support.",
    ],
    [
      "routine-intermediate",
      "intermediate",
      "Intermediate weekly programme (PDF)",
      "Josh's 7-day intermediate calisthenics routine as a PDF to download and follow at your own pace. No coaching support.",
    ],
    [
      "routine-advanced",
      "advanced",
      "Advanced weekly programme (PDF)",
      "Josh's 7-day advanced calisthenics routine as a PDF to download and follow at your own pace. No coaching support.",
    ],
    [
      "customised-plan",
      "any",
      "Customised 7-day plan",
      "Josh builds a 7-day split around your answers: your reps, days, equipment and goals. Delivered as a PDF in your account.",
    ],
  ])
    await db.query(
      "INSERT INTO courses(id,title,level,description,image,published,sample,coaching,product) VALUES($1,$2,$3,$4,$5,false,false,false,$6) ON CONFLICT(id) DO NOTHING",
      [
        id,
        title,
        level,
        description,
        `/images/course-${level === "any" ? "intermediate" : level}-court-1280.webp`,
        id === "customised-plan" ? "customised" : "routine",
      ],
    );
}
