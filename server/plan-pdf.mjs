// Renders a delivered plan as a simple A4 PDF with the standard Helvetica
// fonts, so no font files or PDF libraries are needed. Text is encoded as
// WinAnsi; characters outside it are replaced rather than dropped silently.
const WIN_ANSI = new Map([
  ["€", 0x80],
  ["‚", 0x82],
  ["„", 0x84],
  ["…", 0x85],
  ["‘", 0x91],
  ["’", 0x92],
  ["“", 0x93],
  ["”", 0x94],
  ["•", 0x95],
  ["–", 0x96],
  ["—", 0x97],
  ["™", 0x99],
]);
function encode(text) {
  let out = "";
  for (const ch of text.normalize("NFC")) {
    const code = WIN_ANSI.get(ch) ?? ch.codePointAt(0);
    const byte =
      code === 0x09
        ? 0x20
        : code >= 0x20 &&
            code <= 0xff &&
            !(code >= 0x7f && code < 0xa0 && !WIN_ANSI.has(ch))
          ? code
          : 0x3f;
    const c = String.fromCharCode(byte);
    out += c === "(" || c === ")" || c === "\\" ? `\\${c}` : c;
  }
  return out;
}
// Helvetica averages ~0.5em; wrap conservatively so lines never overflow.
function wrap(line, size, width) {
  const max = Math.floor(width / (size * 0.52));
  const words = line.split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    if (!current) current = word;
    else if (current.length + 1 + word.length <= max) current += ` ${word}`;
    else {
      lines.push(current);
      current = word;
    }
    while (current.length > max) {
      lines.push(current.slice(0, max));
      current = current.slice(max);
    }
  }
  lines.push(current);
  return lines;
}

export function planPdf({ title, subtitle, body }) {
  const [W, H, margin] = [595.28, 841.89, 56];
  const pages = [[]];
  let y = H - margin;
  const add = (text, size, font, gap = 0) => {
    for (const line of text === "" ? [""] : wrap(text, size, W - margin * 2)) {
      if (y - size < margin) {
        pages.push([]);
        y = H - margin;
      }
      y -= size * 1.35;
      if (line)
        pages
          .at(-1)
          .push(
            `BT /${font} ${size} Tf ${margin} ${y.toFixed(2)} Td (${encode(line)}) Tj ET`,
          );
    }
    y -= gap;
  };
  add(title, 20, "F2", 4);
  add(subtitle, 10, "F1", 14);
  for (const line of body.replace(/\r\n?/g, "\n").split("\n"))
    add(line, 11, "F1");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
  ];
  pages.forEach((ops, i) => {
    const footer = `BT /F1 8 Tf ${margin} 28 Td (${encode(`JATHLETEB · Personal plan · Page ${i + 1} of ${pages.length}`)}) Tj ET`;
    const stream = [...ops, footer].join("\n");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`,
      `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
    );
  });
  let pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  const offsets = [];
  objects.forEach((object, i) => {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets
    .map((o) => `${String(o).padStart(10, "0")} 00000 n \n`)
    .join(
      "",
    )}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}
