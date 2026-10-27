import fs from "node:fs/promises";
import React from "react";
import { renderToString } from "react-dom/server";
import { createServer } from "vite";

const server = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
});
try {
  const { App } = await server.ssrLoadModule("/src/App.tsx");
  let html = await fs.readFile("dist/index.html", "utf8");
  // This single-page site has 5 KB of compressed styles. Inline them so the
  // initial image and content can paint without a blocking CSS round trip.
  const styles = [
    ...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g),
  ];
  for (const match of styles) {
    const css = await fs.readFile("dist" + match[1], "utf8");
    html = html.replace(match[0], `<style>${css}</style>`);
  }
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
