import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/barlow-condensed/latin-800.css";
import "@fontsource/manrope/latin-400.css";
import "@fontsource/manrope/latin-600.css";
import { App } from "./App";
import "./styles.css";
import "./experience.css";
import "./mobile-menu.css";

const Platform = lazy(() =>
  import("./platform/Platform").then((module) => ({
    default: module.Platform,
  })),
);
const learning =
  window.location.pathname === "/learn" ||
  window.location.pathname.startsWith("/learn/");
const tree = (
  <React.StrictMode>
    {learning ? (
      <Suspense
        fallback={
          <p role="status" style={{ padding: 32 }}>
            Opening your learning workspace…
          </p>
        }
      >
        <Platform />
      </Suspense>
    ) : (
      <App
        notFound={!["/", "/index.html"].includes(window.location.pathname)}
      />
    )}
  </React.StrictMode>
);
const root = document.getElementById("root")!;
if (root.hasChildNodes()) ReactDOM.hydrateRoot(root, tree);
else ReactDOM.createRoot(root).render(tree);
