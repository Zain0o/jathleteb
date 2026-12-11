import { readFileSync, readdirSync } from "node:fs";
import { z } from "zod";

// Josh's final 12-week programmes, imported from his PDFs by
// scripts/import-programmes.mjs. They are server-only paid content: the
// browser receives a programme only through an access-checked course request.
const text = z.string().trim().min(1).max(2000);
const row = z
  .object({ name: text, prescription: text, rest: text.optional() })
  .strict();
const programmeSchema = z
  .object({
    key: z
      .string()
      .regex(
        /^(beginner|intermediate|advanced)-[35]-day-(bodyweight|weighted)$/,
      ),
    source: z
      .object({ file: text, sha256: z.string().regex(/^[a-f0-9]{64}$/) })
      .strict(),
    level: z.enum(["beginner", "intermediate", "advanced"]),
    days: z.union([z.literal(3), z.literal(5)]),
    weighted: z.boolean(),
    subtitle: text,
    overview: z
      .object({
        phases: z.array(text).length(4),
        days: z
          .array(
            z
              .object({ day: text, cells: z.array(z.string()).length(4) })
              .strict(),
          )
          .length(7),
      })
      .strict(),
    guidance: z
      .array(z.object({ heading: text, items: z.array(text).min(1) }).strict())
      .min(1),
    phases: z
      .array(
        z
          .object({
            label: text,
            from: z.number().int().min(1).max(12),
            to: z.number().int().min(1).max(12),
            notes: z.array(text),
            days: z
              .array(
                z
                  .object({
                    day: z.enum([
                      "Monday",
                      "Tuesday",
                      "Wednesday",
                      "Thursday",
                      "Friday",
                      "Saturday",
                      "Sunday",
                    ]),
                    focus: text,
                    notes: z.array(text),
                    sections: z
                      .array(
                        z
                          .object({
                            columns: z.array(text).min(1).max(2),
                            notes: z.array(text),
                            rows: z.array(row).min(1),
                          })
                          .strict(),
                      )
                      .min(1),
                  })
                  .strict(),
              )
              .min(1),
          })
          .strict(),
      )
      .min(1),
  })
  .strict()
  .superRefine((p, ctx) => {
    if (
      p.key !==
      `${p.level}-${p.days}-day-${p.weighted ? "weighted" : "bodyweight"}`
    )
      ctx.addIssue({
        code: "custom",
        message: "Programme key does not match its contents.",
      });
    if (p.level === "beginner" && p.weighted)
      ctx.addIssue({
        code: "custom",
        message: "Beginner programmes are bodyweight only.",
      });
    // The phases must cover weeks 1–12 exactly once, in order.
    let week = 1;
    for (const phase of p.phases) {
      if (phase.from !== week || phase.to < phase.from)
        ctx.addIssue({
          code: "custom",
          message: `Weeks are not contiguous at ${phase.label}.`,
        });
      week = phase.to + 1;
    }
    if (week !== 13)
      ctx.addIssue({
        code: "custom",
        message: "Programme does not cover 12 weeks.",
      });
  });

const directory = new URL("./programmes/", import.meta.url);
export const programmes = new Map(
  readdirSync(directory)
    .filter((file) => file.endsWith(".json"))
    .map((file) => {
      const programme = programmeSchema.parse(
        JSON.parse(readFileSync(new URL(file, directory), "utf8")),
      );
      return [programme.key, Object.freeze(programme)];
    }),
);

// Catalogue metadata only: safe to show before purchase.
export const programmeSummary = (key) => {
  const p = key ? programmes.get(key) : undefined;
  return p
    ? { key: p.key, level: p.level, days: p.days, weighted: p.weighted }
    : null;
};

// Full content. Callers must have checked course access first.
export const programmeContent = (key) => {
  const p = key ? programmes.get(key) : undefined;
  if (!p) return null;
  const { source: _source, ...content } = p;
  return content;
};
