export async function seedCourses(db) {
  for (const [level, title, image, topics] of [
    [
      "beginner",
      "Beginner foundations",
      "training-parallettes.webp",
      [
        "Warm-up & preparation",
        "The push-up",
        "Bodyweight row",
        "Your first training week",
      ],
    ],
    [
      "intermediate",
      "Build your strength",
      "training-bars.webp",
      [
        "Review your foundations",
        "Pulling strength",
        "Dips & control",
        "Plan your training week",
      ],
    ],
    [
      "advanced",
      "Own your bodyweight",
      "athlete.webp",
      [
        "Assess your starting point",
        "Strength & skill practice",
        "Controlled holds",
        "Review your progression",
      ],
    ],
  ]) {
    await db.query(
      "INSERT INTO courses(id,title,level,description,image,published,sample,coaching) VALUES($1,$2,$3,$4,$5,true,true,true) ON CONFLICT DO NOTHING",
      [
        level,
        title,
        level,
        "Sample curriculum for exploring the JATHLETEB platform. Final training instruction, videos and PDFs will be supplied and approved by Josh.",
        `/images/${image}`,
      ],
    );
    for (let i = 0; i < topics.length; i++)
      await db.query(
        "INSERT INTO lessons(id,course_id,title,position,body) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
        [
          `${level}-${i + 1}`,
          level,
          topics[i],
          i,
          `This is a sample lesson for the platform preview, not Josh’s finished training programme.\n\nUse this space to explore lesson notes, resources and completion tracking. Josh will add the actual coaching instructions, demonstration videos and workout guidance before the programme is sold.\n\nUse Continue to explore sample progress. Video lessons save progress and open the next lesson automatically when playback finishes.`,
        ],
      );
  }
}
