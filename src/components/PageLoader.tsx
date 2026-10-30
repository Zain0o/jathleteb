import { useEffect, useState } from "react";
import { BrandLoader } from "./BrandLoader";
export function PageLoader() {
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const hero = document.querySelector<HTMLImageElement>(".hero img");
    const imagePending = Boolean(hero && !hero.complete),
      fontsPending = document.fonts.status !== "loaded";
    if (!imagePending && !fontsPending) return;
    setLoading(true);
    let alive = true;
    const timer = setTimeout(() => {
      if (alive) setLoading(false);
    }, 2500);
    const image = hero?.decode().catch(() => {}) ?? Promise.resolve();
    void Promise.all([document.fonts.ready, image]).then(() => {
      if (alive) {
        clearTimeout(timer);
        setLoading(false);
      }
    });
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);
  return loading ? (
    <div className="page-loading-mark">
      <BrandLoader />
    </div>
  ) : null;
}
