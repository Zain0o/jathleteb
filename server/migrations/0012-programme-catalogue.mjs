import { programmes } from "../programmes.mjs";

const levelName = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

// Links paid courses to Josh's final 12-week programmes and adds the ten
// variants as unpublished drafts. Josh adds a Stripe Price ID and publishes each
// one from Coach Studio; nothing here makes a programme purchasable.
export async function migrateProgrammeCatalogue(db) {
  await db.query("ALTER TABLE courses ADD COLUMN programme_key text UNIQUE");
  // A linked programme is paid content and can never be a free sample.
  await db.query(
    "ALTER TABLE courses ADD CONSTRAINT programme_not_sample CHECK (programme_key IS NULL OR NOT sample)",
  );
  for (const p of [...programmes.values()].sort((a, b) =>
    a.key.localeCompare(b.key),
  )) {
    const title = `${levelName[p.level]} 12-week programme · ${p.days} days · ${p.weighted ? "Weighted" : "Bodyweight"}`;
    await db.query(
      "INSERT INTO courses(id,title,level,description,image,published,sample,coaching,programme_key) VALUES($1,$2,$3,$4,$5,false,false,false,$1) ON CONFLICT(id) DO NOTHING",
      [
        p.key,
        title,
        p.level,
        `12 weeks · ${p.days} days a week · ${p.weighted ? "Weighted included" : "Bodyweight"}. ${p.subtitle}`,
        `/images/course-${p.level}-court-1280.webp`,
      ],
    );
  }
}
