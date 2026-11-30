import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { BrandLoader } from "./BrandLoader";

export function Reveal({
  children,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let animation: Animation | undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        animation = el.animate(
          [
            { opacity: 0, transform: "translateY(24px)" },
            { opacity: 1, transform: "translateY(0px)" },
          ],
          {
            duration: 650,
            delay: delay * 1000,
            easing: "cubic-bezier(.16,1,.3,1)",
            fill: "both",
          },
        );
        observer.disconnect();
      },
      { threshold: 0.12 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      animation?.cancel();
    };
  }, [delay]);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

export function HeroImage() {
  const portrait = useRef<HTMLImageElement>(null);
  const [showLoader, setShowLoader] = useState(false);
  useEffect(() => {
    const image = portrait.current;
    if (!image || image.complete) return;
    const timer = window.setTimeout(() => setShowLoader(!image.complete), 250);
    return () => window.clearTimeout(timer);
  }, []);
  const ref = useRef<HTMLDivElement>(null);
  // Scroll parallax: the portrait moves down by up to 12% of its height while
  // the hero scrolls from the top of the viewport until its bottom edge
  // reaches it. The CSS `scale` property is separate, so it is unaffected.
  useEffect(() => {
    const visual = ref.current;
    const image = portrait.current;
    if (!visual || !image) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const update = () => {
      frame = 0;
      const { top, height } = visual.getBoundingClientRect();
      const progress = reduce.matches
        ? 0
        : Math.min(1, Math.max(0, -top / Math.max(height, 1)));
      image.style.transform = progress
        ? `translateY(${progress * 12}%)`
        : "none";
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    addEventListener("scroll", schedule, { passive: true });
    addEventListener("resize", schedule);
    reduce.addEventListener("change", schedule);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", schedule);
      removeEventListener("resize", schedule);
      reduce.removeEventListener("change", schedule);
    };
  }, []);
  return (
    <div ref={ref} className="hero-visual">
      <img
        ref={portrait}
        onLoad={() => setShowLoader(false)}
        onError={() => setShowLoader(false)}
        src="/images/hero.avif"
        srcSet="/images/hero-small.avif 640w, /images/hero-medium.avif 800w, /images/hero.avif 1200w"
        sizes="(max-width: 767px) 100vw, (max-width: 1100px) 62vw, (min-width: 1720px) 930px, 58vw"
        alt="Josh at the outdoor calisthenics bars"
        width="1200"
        height="1800"
        fetchPriority="high"
      />
      <div className="hero-fade" />
      {showLoader && (
        <div className="hero-loading">
          <BrandLoader label="Loading portrait…" />
        </div>
      )}
    </div>
  );
}
