import { useEffect, useState } from "react";
import { levels, nonePublished } from "./data";
import type { Level, PublishedProducts } from "./data";

type CourseSummary = { id?: unknown };

export function publishedProductsFrom(
  courses: CourseSummary[],
): PublishedProducts {
  const ids = new Set(
    courses
      .map((course) => course.id)
      .filter((id): id is string => typeof id === "string"),
  );
  const routine = Object.fromEntries(
    levels.map((level) => [level, ids.has(`routine-${level}`)]),
  ) as Record<Level, boolean>;
  return { routine, customised: ids.has("customised-plan") };
}

// Reads the public catalogue so the home page only advertises products that
// are actually published. Until the catalogue answers, or when it cannot be
// reached, nothing is presented as on sale.
export function usePublishedProducts(): PublishedProducts {
  const [published, setPublished] = useState(nonePublished);
  useEffect(() => {
    let cancelled = false;
    void fetch("/api/courses", {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    })
      .then(async (response) => {
        if (
          !response.ok ||
          !response.headers.get("content-type")?.includes("application/json")
        )
          return null;
        const data: unknown = await response.json();
        if (
          typeof data !== "object" ||
          data === null ||
          !Array.isArray((data as { courses?: unknown }).courses)
        )
          return null;
        return publishedProductsFrom(
          (data as { courses: CourseSummary[] }).courses,
        );
      })
      .then((next) => {
        if (!cancelled && next) setPublished(next);
      })
      .catch(() => {
        /* An unreachable catalogue keeps the home page in its not-for-sale state. */
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return published;
}
