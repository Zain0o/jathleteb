import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";
import "@fontsource/barlow-condensed/latin-800.css";
import "@fontsource/barlow-condensed/latin-800-italic.css";
import "@fontsource/manrope/latin-400.css";
import "@fontsource/manrope/latin-600.css";
import "@fontsource/manrope/latin-700.css";
import { App } from "./App";
import { LearningBoot } from "./components/LearningBoot";
import type { PolicyKey } from "./legal/content";
import "./styles.css";
import "./experience.css";
import "./hero.css";
import "./mobile-menu.css";

const Platform = lazy(() =>
  import("./platform/Platform").then((module) => ({
    default: module.Platform,
  })),
);
const learning =
  window.location.pathname === "/learn" ||
  window.location.pathname.startsWith("/learn/");
const policyPath = window.location.pathname.replace(/\/$/, "").slice(1);
const policy = ["terms", "privacy", "copyright"].includes(policyPath)
  ? (policyPath as PolicyKey)
  : undefined;
const publicPage =
  !!policy || ["/", "/index.html"].includes(window.location.pathname);
const tree = (
  <React.StrictMode>
    {learning ? (
      <Suspense fallback={<LearningBoot />}>
        <Platform />
      </Suspense>
    ) : (
      <App policy={policy} notFound={!publicPage} />
    )}
    {import.meta.env.PROD && import.meta.env.VITE_ON_VERCEL && publicPage && (
      <>
        <Analytics
          beforeSend={(event) => ({
            ...event,
            url: window.location.origin + window.location.pathname,
          })}
        />
        <SpeedInsights />
      </>
    )}
  </React.StrictMode>
);
const root = document.getElementById("root")!;
// Only the marketing/404 pages are pre-rendered. Learning routes are client
// rendered, including when a static preview falls back to the homepage HTML.
if (!learning && root.hasChildNodes()) ReactDOM.hydrateRoot(root, tree);
else ReactDOM.createRoot(root).render(tree);
