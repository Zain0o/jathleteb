import fs from "node:fs/promises";
import React from "react";
import { renderToString } from "react-dom/server";
import { createServer } from "vite";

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
  let html = await fs.readFile("dist/index.html", "utf8");
  await fs.mkdir("dist/learn", { recursive: true });
  const learningHtml = html
    .replace(
      /<title>[\s\S]*?<\/title>/,
      "<title>Learning & coaching | JATHLETEB</title>",
    )
    .replace(/<link\b[^>]*rel="canonical"[^>]*>/g, "")
    .replace(/<link\b[^>]*rel="preload"[^>]*as="image"[^>]*>/g, "")
    .replace(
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
    const policyHtml = html
      .replace('<div id="root"></div>', `<div id="root">${policyBody}</div>`)
      .replace(
        /<title>[\s\S]*?<\/title>/,
        `<title>${titles[policy]} | JATHLETEB</title>`,
      )
      .replace(/<link\b[^>]*rel="canonical"[^>]*>/g, "")
      .replace(/<link\b[^>]*rel="preload"[^>]*as="image"[^>]*>/g, "");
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
  console.log("Pre-rendered complete page content into dist/index.html.");
} finally {
  await server.close();
}
