import fs from "node:fs/promises";
import path from "node:path";

const walk = async (dir) => {
  const results = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) results.push(...(await walk(p)));
    else if (e.name === "SKILL.md") results.push(p);
  }
  return results;
};
await fs.mkdir("research/raw", { recursive: true });
await fs.mkdir("public/images", { recursive: true });
const catalog = [];
for (const file of await walk("accumulated")) {
  const text = await fs.readFile(file, "utf8");
  const front = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  catalog.push({
    file,
    name:
      front?.[1].match(/^name:\s*(.+)/m)?.[1] ??
      path.basename(path.dirname(file)),
    description: front?.[1].match(/^description:\s*(.+)/m)?.[1] ?? "",
    bytes: Buffer.byteLength(text),
  });
}
await fs.writeFile(
  "research/skills-catalog.json",
  JSON.stringify(catalog, null, 2),
);
const html = await fs.readFile("/tmp/jathleteb-linktree.html", "utf8");
const data = JSON.parse(
  html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)[1],
).props.pageProps.account;
const links = data.links
  .filter((l) => l.url)
  .map((l) => ({
    title: l.title,
    url: l.url,
    thumbnail: l.modifiers?.thumbnailUrl,
  }));
await fs.writeFile(
  "research/linktree.json",
  JSON.stringify(
    { checked: "2026-10-27", avatar: data.profilePictureUrl, links },
    null,
    2,
  ),
);
const pages = await Promise.all(
  links.map(async (l, i) => {
    try {
      const r = await fetch(l.url, {
        signal: AbortSignal.timeout(40000),
        headers: { "User-Agent": "Mozilla/5.0" },
      });
      const body = await r.text();
      await fs.writeFile(`research/raw/page-${i}.html`, body);
      const text = body
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      return {
        ...l,
        status: r.status,
        finalUrl: r.url,
        text: text.slice(0, 24000),
      };
    } catch (e) {
      return { ...l, error: e.message };
    }
  }),
);
await fs.writeFile("research/pages.json", JSON.stringify(pages, null, 2));
const images = [
  { name: "josh-profile", url: data.profilePictureUrl },
  ...links
    .filter((l) => l.thumbnail)
    .map((l, i) => ({ name: `training-${i + 1}`, url: l.thumbnail })),
];
await Promise.all(
  images.map(async (a) => {
    const r = await fetch(a.url);
    if (!r.ok) throw Error(r.status);
    await fs.writeFile(
      `public/images/${a.name}.jpg`,
      Buffer.from(await r.arrayBuffer()),
    );
  }),
);
console.log(
  JSON.stringify(
    {
      skills: catalog.length,
      pages: pages.map((p) => ({
        title: p.title,
        status: p.status,
        error: p.error,
        text: p.text?.slice(0, 12000),
      })),
      images,
    },
    null,
    2,
  ),
);
