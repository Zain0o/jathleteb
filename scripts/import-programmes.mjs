// Developer tool: converts Josh's final programme PDFs into the server-only
// JSON the platform renders. Requires Poppler's `pdftotext` and is never run in
// production or in check containers. Usage:
//   node scripts/import-programmes.mjs "<folder with the final PDFs>"
// The importer refuses to write anything unless every word of each 12-week PDF
// (apart from page furniture) appears in the structured output.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const DAYS = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
];
const REST =
  /^(.*?\S)\s+(\d+(?:–\d+)?\+?\s(?:sec|min)(?:\sper\s(?:step|round))?|Your own pace|Rest of the minute)$/;

const pdfText = (file, layout) =>
  execFileSync(
    "pdftotext",
    [...(layout ? ["-layout"] : []), "-enc", "UTF-8", file, "-"],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
const isFooter = (line) => /^\s*JATHLETEB\s{2,}.*\s\d+\s*$/.test(line);
const cells = (line) => line.trim().split(/\s{2,}/);
const indent = (line) => line.length - line.trimStart().length;
const sentence = (s) =>
  (s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()).replace(
    /\bemom\b/g,
    "EMOM",
  );

export function parseProgramme(text) {
  const lines = text
    .split("\n")
    .map((l) => l.replaceAll("\f", "").replace(/\s+$/, ""))
    .filter((l) => l.trim() && !isFooter(l));
  let i = 0;
  const next = () => lines[i++];
  const peek = () => lines[i];
  // Title block.
  const header = [];
  while (i < lines.length && peek().trim() !== "YOUR WEEK")
    header.push(next().trim());
  const subtitleStart = header.findIndex((l) => l.startsWith("12 weeks ·"));
  const subtitle = header.slice(subtitleStart).join(" ");
  const level = header.find((l) =>
    /^(BEGINNER|INTERMEDIATE|ADVANCED)$/.test(l),
  );
  const meta =
    /^12 weeks · (\d) days a week · (Bodyweight|Weighted Included)\. (.*)$/.exec(
      subtitle,
    );
  if (!level || !meta) throw new Error("Unrecognised programme title block.");
  next(); // YOUR WEEK
  // Weekly overview: column positions come from the phase header row.
  const phaseRow = next();
  const columns = [...phaseRow.matchAll(/WEEKS? \d+(?:–\d+)?/g)].map((m) => ({
    label: m[0],
    start: m.index,
  }));
  const overview = [];
  while (!/^HOW TO USE THIS PLAN$/.test(peek().trim())) {
    const line = next();
    const dayMatch = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/.exec(line);
    if (dayMatch)
      overview.push({ day: dayMatch[1], cells: columns.map(() => "") });
    const row = overview.at(-1);
    for (const m of line.matchAll(/\S+(?: \S+)*/g)) {
      if (dayMatch && m.index === 0) continue;
      let col = 0;
      for (let c = 0; c < columns.length; c++)
        if (m.index >= columns[c].start - 2) col = c;
      row.cells[col] = row.cells[col] ? `${row.cells[col]} ${m[0]}` : m[0];
    }
  }
  // Guidance pages.
  next(); // HOW TO USE THIS PLAN
  const guidance = [];
  while (!/^WEEKS? \d/.test(peek())) {
    const line = next();
    if (line.trim() === line && /^[A-Z][A-Z’' ]+$/.test(line))
      guidance.push({ heading: sentence(line), items: [] });
    else if (/^\s*–\s/.test(line))
      guidance.at(-1).items.push(line.replace(/^\s*–\s+/, ""));
    else if (indent(line) > 0 && guidance.at(-1)?.items.length)
      guidance.at(-1).items[guidance.at(-1).items.length - 1] +=
        ` ${line.trim()}`;
    else guidance.at(-1).items.push(line.trim());
  }
  // Phases → days → sections → rows.
  const phases = [];
  while (i < lines.length) {
    const line = next();
    const phase = /^(WEEKS? (\d+)(?:–(\d+))?)$/.exec(line.trim());
    if (phase) {
      phases.push({
        label: sentence(phase[1]).replace("Week", "Week"),
        from: Number(phase[2]),
        to: Number(phase[3] ?? phase[2]),
        notes: [],
        days: [],
      });
      continue;
    }
    const current = phases.at(-1);
    const day = new RegExp(`^(\\d{2})\\s+(${DAYS.join("|")})\\s{2,}(.+)$`).exec(
      line.trim(),
    );
    if (day) {
      current.days.push({
        day: sentence(day[2]),
        focus: sentence(day[3].trim()),
        notes: [],
        sections: [],
        pending: [],
      });
      continue;
    }
    const today = current.days.at(-1);
    if (!today) {
      current.notes.push(line.trim());
      continue;
    }
    const table = /^EXERCISE\s{2,}(.+)$/.exec(line.trim());
    if (table) {
      const head = cells(table[1]);
      today.sections.push({
        columns: head,
        notes: today.pending.splice(0),
        rows: [],
      });
      continue;
    }
    const section = today.sections.at(-1);
    if (indent(line) >= 10 && section?.rows.length) {
      const row = section.rows.at(-1);
      const extra = line.trim();
      row.prescription += /^[A-Z]/.test(extra) ? `\n${extra}` : ` ${extra}`;
      continue;
    }
    const parts = cells(line);
    const twoColumn = section && section.columns.length === 2;
    if (section && parts.length >= 2 && (twoColumn || parts.length >= 2)) {
      let [name, ...rest] = parts;
      let prescription, restTime;
      if (twoColumn) {
        if (rest.length === 2) [prescription, restTime] = rest;
        else {
          const split = REST.exec(rest.join(" "));
          if (!split)
            throw new Error(`Missing rest time in row: ${line.trim()}`);
          [, prescription, restTime] = split;
        }
      } else prescription = rest.join(" ");
      section.rows.push({
        name,
        prescription,
        ...(restTime ? { rest: restTime } : {}),
      });
      continue;
    }
    // A free-standing line describes the next table, or the day if none follows.
    today.pending.push(line.trim());
  }
  for (const p of phases)
    for (const d of p.days) {
      d.notes.push(...d.pending);
      delete d.pending;
      // Instructions written before the first table describe the whole day;
      // a round description ("5 rounds · …") belongs to its own table.
      const first = d.sections[0];
      if (first) {
        const dayNotes = first.notes.filter(
          (n) => !/^\d+(?:–\d+)? rounds\b/.test(n),
        );
        d.notes.unshift(...dayNotes);
        first.notes = first.notes.filter((n) => !dayNotes.includes(n));
      }
    }
  return {
    level: level.toLowerCase(),
    days: Number(meta[1]),
    weighted: meta[2] === "Weighted Included",
    subtitle: meta[3],
    overview: {
      phases: columns.map((c) => sentence(c.label)),
      days: overview,
    },
    guidance,
    phases,
  };
}

// Every word in the PDF must appear in the structured output.
const words = (s) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}%+–×’'.,:()/-]+/gu, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^[.,:()]+|[.,:()]+$/g, ""))
    .filter(Boolean);
function verify(text, programme) {
  // Drop only furniture the interface recreates: the title block, the two
  // page headings, the "EXERCISE" column label and the 01–07 day numbers.
  const body = text
    .replaceAll("\f", "")
    .split("\n")
    .filter((l) => !isFooter(l));
  const from = body.findIndex((l) => l.trim() === "YOUR WEEK") + 1;
  const source = new Map();
  for (const w of words(
    body
      .slice(from)
      .filter((l) => l.trim() !== "HOW TO USE THIS PLAN")
      .join("\n"),
  ))
    if (w !== "exercise" && w !== "–" && !/^0[1-7]$/.test(w))
      source.set(w, (source.get(w) ?? 0) + 1);
  for (const w of words(JSON.stringify(programme).replaceAll("\\n", " ")))
    if (source.has(w)) source.set(w, source.get(w) - 1);
  const missing = [...source].filter(([, n]) => n > 0);
  if (missing.length)
    throw new Error(
      `Words missing from structured output: ${missing.map(([w, n]) => `${w}×${n}`).join(", ")}`,
    );
}

function run(folder) {
  const dir = resolve(folder);
  const files = readdirSync(dir).filter((f) => f.endsWith(".pdf"));
  const out = join(root, "server/programmes");
  mkdirSync(out, { recursive: true });
  const index = [];
  for (const file of files
    .filter((f) => /^JathleteB_.*_\d-Day_/.test(f))
    .sort()) {
    const path = join(dir, file);
    const text = pdfText(path, true);
    const programme = parseProgramme(text);
    verify(text, programme);
    const key = `${programme.level}-${programme.days}-day-${programme.weighted ? "weighted" : "bodyweight"}`;
    const sha256 = createHash("sha256")
      .update(readFileSync(path))
      .digest("hex");
    writeFileSync(
      join(out, `${key}.json`),
      `${JSON.stringify({ key, source: { file, sha256 }, ...programme }, null, 2)}\n`,
    );
    index.push(key);
    console.log(`${key} ← ${file}`);
  }
  if (index.length !== 10)
    throw new Error(`Expected 10 programmes, found ${index.length}.`);
  // The £25 weekly routines remain the coach-review drafting sources.
  for (const level of ["Beginner", "Intermediate", "Advanced"]) {
    const file = files.find(
      (f) => f === `£25 JathleteB ${level} Calisthenics Programme.pdf`,
    );
    if (!file) throw new Error(`Missing £25 ${level} programme.`);
    const path = join(dir, file);
    writeFileSync(
      join(root, `server/programme-sources/${level.toLowerCase()}.json`),
      `${JSON.stringify(
        {
          title: `JathleteB ${level} Calisthenics Programme`,
          revision: "2026-12-06",
          source: {
            file: basename(path),
            sha256: createHash("sha256")
              .update(readFileSync(path))
              .digest("hex"),
          },
          // Keep each table row on one line for the coach and the AI draft.
          text: pdfText(path, true)
            .replaceAll("\f", "")
            .split("\n")
            .filter((l) => !isFooter(l))
            .map((l) => l.replace(/\s+$/, "").replace(/ {3,}/g, "   "))
            .join("\n")
            .replace(/\n{3,}/g, "\n\n")
            .trim(),
          corrections: [],
        },
        null,
        2,
      )}\n`,
    );
    console.log(`programme-sources/${level.toLowerCase()} ← ${file}`);
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.argv.length !== 3)
    throw new Error('Usage: node scripts/import-programmes.mjs "<folder>"');
  run(process.argv[2]);
}
