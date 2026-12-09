import { z } from "zod";
import { fail } from "./security.mjs";
import { programmes } from "./programmes.mjs";

// Josh's free trial of a 12-week programme: the real week → day → exercise
// layout, with every name and number replaced by "XXX" on the server, except
// the first week-1 occurrence of pull-ups, dips and squats. Locked content is
// never sent to the browser, so it cannot be revealed by inspecting the page.
const LOCKED = "XXX";
const UNLOCKED = [/^pull-ups$/i, /^dips$/i, /^squats$/i];

export function trialProgramme(key) {
  const p = programmes.get(key);
  if (!p) return null;
  const open = new Set();
  const week1 = p.phases[0];
  // Prefer an occurrence in a sets × reps table, so the open example shows
  // real sets, reps and rest; fall back to a circuit if that is the only one.
  for (const pattern of UNLOCKED)
    for (const tableOnly of [true, false]) {
      let found = null;
      find: for (const [d, day] of week1.days.entries())
        for (const [s, section] of day.sections.entries())
          if (!tableOnly || section.columns.length === 2)
            for (const [r, row] of section.rows.entries())
              if (pattern.test(row.name)) {
                found = `${d}-${s}-${r}`;
                break find;
              }
      if (found) {
        open.add(found);
        break;
      }
    }
  return {
    key: p.key,
    level: p.level,
    days: p.days,
    weighted: p.weighted,
    trial: true,
    subtitle: p.subtitle,
    overview: {
      phases: p.overview.phases,
      days: p.overview.days.map((d) => ({
        day: d.day,
        cells: d.cells.map((c) => (/^rest$/i.test(c) ? c : LOCKED)),
      })),
    },
    guidance: [
      {
        heading: "How to use this plan",
        items: ["Included with the 12-week programme."],
      },
    ],
    phases: p.phases.map((phase, ph) => ({
      label: phase.label,
      from: phase.from,
      to: phase.to,
      notes: [],
      days: phase.days.map((day, d) => ({
        day: day.day,
        focus: LOCKED,
        notes: [],
        sections: day.sections.map((section, s) => ({
          columns: section.columns,
          notes: [],
          rows: section.rows.map((row, r) =>
            ph === 0 && open.has(`${d}-${s}-${r}`)
              ? { ...row, locked: false }
              : {
                  name: LOCKED,
                  prescription: LOCKED,
                  ...(row.rest ? { rest: LOCKED } : {}),
                  locked: true,
                },
          ),
        })),
      })),
    })),
  };
}

export async function trialRoutes(app) {
  app.get(
    "/api/programmes/:key/trial",
    { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (request) => {
      const key = z.string().max(60).parse(request.params.key);
      const programme = trialProgramme(key);
      if (!programme) fail(404, "Programme not found.");
      return { programme };
    },
  );
}
