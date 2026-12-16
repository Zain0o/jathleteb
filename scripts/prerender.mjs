import fs from "node:fs/promises";
import React from "react";
import { renderToString } from "react-dom/server";
import { createServer } from "vite";

// The learning area renders only after the entry script has loaded and then
// imported the Platform chunk. Preloading that chunk, its own imports and its
// stylesheet from the HTML downloads them alongside the entry instead.
async function withPlatformPreloads(html) {
  const assets = await fs.readdir("dist/assets");
  const only = (pattern, label) => {
    const matches = assets.filter((name) => pattern.test(name));
    if (matches.length !== 1)
      throw new Error(
        `Expected exactly one ${label} in dist/assets, found ${matches.length}: ${matches.join(", ") || "none"}`,
      );
    return matches[0];
  };
  const script = only(/^Platform-[\w-]+\.js$/, "Platform chunk");
  const stylesheet = only(/^Platform-[\w-]+\.css$/, "Platform stylesheet");
  const entry = html.match(/<script type="module"[^>]*src="\/assets\/([^"]+)"/);
  if (!entry) throw new Error("No entry module script in dist/index.html");
  const entrySource = await fs.readFile(`dist/assets/${entry[1]}`, "utf8");
  for (const name of [script, stylesheet])
    if (!entrySource.includes(`assets/${name}`))
      throw new Error(`The entry script does not load ${name}`);
  // Static imports and re-exports in the minified chunk: named, default,
  // namespace and side-effect forms, e.g. import{a as b}from"./x-123.js".
  // Dynamic import("./x.js") calls (the lazy coach screens) never match.
  // Files the HTML already loads, such as the entry itself, are skipped.
  const source = await fs.readFile(`dist/assets/${script}`, "utf8");
  const imports = [
    ...source.matchAll(
      /\b(?:import|export)\s*(?:(?:[\w$]+\s*,?\s*)?(?:\*\s*as\s*[\w$]+|\*|\{[^}]*\})?\s*from\s*)?"\.\/([\w-]+\.js)"/g,
    ),
  ].map((match) => match[1]);
  const modules = [script, ...new Set(imports)].filter(
    (name) => !html.includes(`/assets/${name}"`),
  );
  if (html.split("</head>").length !== 2)
    throw new Error("Expected exactly one </head> in dist/index.html");
  // A preload, not a blocking stylesheet: the boot screen is styled by the
  // entry CSS, and Vite applies this file before it renders the platform.
  const links = [
    ...modules.map(
      (name) => `<link rel="modulepreload" crossorigin href="/assets/${name}">`,
    ),
    `<link rel="preload" as="style" crossorigin href="/assets/${stylesheet}">`,
  ];
  return html.replace("</head>", `${links.join("\n")}\n</head>`);
}

const siteUrl = "https://jathleteb-site.vercel.app/";
const attribute = (text) =>
  text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
function replaceOnce(html, pattern, replacement) {
  const count = html.split(new RegExp(pattern.source, "g")).length - 1;
  if (count !== 1)
    throw new Error(
      `Expected exactly one ${pattern} in the page, found ${count}`,
    );
  return html.replace(pattern, () => replacement);
}

// Server rendering needs no browser dependency pre-bundling. A separate cache
// and no discovery stop a build from replacing the optimized dependencies of a
// dev server running from the same checkout ("504 Outdated Optimize Dep").
const server = await createServer({
  server: { middlewareMode: true, hmr: false },
  appType: "custom",
  cacheDir: "node_modules/.vite-prerender",
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { App } = await server.ssrLoadModule("/src/App.tsx");
  const { policies } = await server.ssrLoadModule("/src/legal/content.ts");
  let html = await fs.readFile("dist/index.html", "utf8");
  await fs.mkdir("dist/learn", { recursive: true });
  const learningDescription =
    "Follow your calisthenics programme, log workouts and check in with Josh in the JATHLETEB learning workspace.";
  let learningHtml = (await withPlatformPreloads(html))
    .replace(
      /<title>[\s\S]*?<\/title>/,
      "<title>Learning & coaching | JATHLETEB</title>",
    )
    .replace(/<link\b[^>]*rel="canonical"[^>]*>/g, "")
    .replace(/<link\b[^>]*rel="preload"[^>]*as="image"[^>]*>/g, "");
  learningHtml = replaceOnce(
    learningHtml,
    /<meta\s+name="description"[^>]*>/,
    `<meta name="description" content="${attribute(learningDescription)}" />`,
  );
  learningHtml = replaceOnce(
    learningHtml,
    /<meta\s+property="og:description"[^>]*>/,
    `<meta property="og:description" content="${attribute(learningDescription)}" />`,
  );
  learningHtml = learningHtml.replace(
    "</head>",
    '<meta name="robots" content="noindex,nofollow" /></head>',
  );
  await fs.writeFile("dist/learn/index.html", learningHtml);
  for (const policy of ["terms", "privacy", "copyright"]) {
    const titles = {
      terms: "Terms of use",
      privacy: "Privacy notice",
      copyright: "Copyright & content licence",
    };
    const policyBody = renderToString(React.createElement(App, { policy }));
    // Each policy page describes and links to itself rather than repeating
    // the homepage's search and link-preview metadata.
    const url = `${siteUrl}${policy}`;
    const title = `${titles[policy]} | JATHLETEB`;
    const description = attribute(policies[policy].description);
    let policyHtml = html
      .replace('<div id="root"></div>', `<div id="root">${policyBody}</div>`)
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
      .replace(/<link\b[^>]*rel="preload"[^>]*as="image"[^>]*>/g, "");
    for (const [pattern, tag] of [
      [
        /<meta\s+name="description"[^>]*>/,
        `<meta name="description" content="${description}" />`,
      ],
      [
        /<meta\s+property="og:title"[^>]*>/,
        `<meta property="og:title" content="${attribute(title)}" />`,
      ],
      [
        /<meta\s+property="og:description"[^>]*>/,
        `<meta property="og:description" content="${description}" />`,
      ],
      [
        /<meta\s+property="og:url"[^>]*>/,
        `<meta property="og:url" content="${url}" />`,
      ],
      [
        /<link\b[^>]*rel="canonical"[^>]*>/,
        `<link rel="canonical" href="${url}" />`,
      ],
    ])
      policyHtml = replaceOnce(policyHtml, pattern, tag);
    await fs.mkdir(`dist/${policy}`, { recursive: true });
    await fs.writeFile(`dist/${policy}/index.html`, policyHtml);
  }
  // Keep Vite's same-origin stylesheet links. This lets the production CSP
  // reject injected style blocks while retaining element styles for Motion.
  const body = renderToString(React.createElement(App));
  await fs.writeFile(
    "dist/index.html",
    html.replace('<div id="root"></div>', `<div id="root">${body}</div>`),
  );
  const notFoundBody = renderToString(
    React.createElement(App, { notFound: true }),
  );
  let notFoundHtml = html.replace(
    '<div id="root"></div>',
    `<div id="root">${notFoundBody}</div>`,
  );
  notFoundHtml = notFoundHtml.replace(
    /<title>[\s\S]*?<\/title>/,
    "<title>404 | Back to the basics | JATHLETEB</title>",
  );
  notFoundHtml = notFoundHtml.replace(/<link\b[^>]*rel="canonical"[^>]*>/g, "");
  notFoundHtml = notFoundHtml.replace(
    /<link\b[^>]*rel="preload"[^>]*as="image"[^>]*>/g,
    "",
  );
  notFoundHtml = notFoundHtml.replace(
    "</head>",
    '<meta name="robots" content="noindex,follow" /></head>',
  );
  await fs.writeFile("dist/404.html", notFoundHtml);

  // Build check: the learning shell must not reuse the home page description,
  // and each policy canonical/og:url must match the internal link form and sitemap.
  const descriptionOf = (page) =>
    page.match(/<meta\s+name="description"\s+content="([^"]*)"\s*\/>/)?.[1];
  const [homePage, learnPage, sitemap] = await Promise.all(
    ["dist/index.html", "dist/learn/index.html", "dist/sitemap.xml"].map(
      (file) => fs.readFile(file, "utf8"),
    ),
  );
  const homeDescription = descriptionOf(homePage);
  const learnDescription = descriptionOf(learnPage);
  if (!learnDescription || learnDescription === homeDescription)
    throw new Error(
      "dist/learn/index.html must have its own meta description, different from the home page.",
    );
  for (const policy of ["terms", "privacy", "copyright"]) {
    const page = await fs.readFile(`dist/${policy}/index.html`, "utf8");
    const expected = `${siteUrl}${policy}`;
    const canonical = page.match(
      /<link\b[^>]*rel="canonical"[^>]*href="([^"]*)"/,
    )?.[1];
    const ogUrl = page.match(
      /<meta\s+property="og:url"[^>]*content="([^"]*)"/,
    )?.[1];
    if (canonical !== expected || ogUrl !== expected)
      throw new Error(
        `${policy} canonical and og:url must equal ${expected}, got ${canonical} and ${ogUrl}.`,
      );
    if (!sitemap.includes(`<loc>${expected}</loc>`))
      throw new Error(`sitemap.xml must list ${expected}.`);
  }
  console.log("Pre-rendered complete page content into dist/index.html.");
} finally {
  await server.close();
}
