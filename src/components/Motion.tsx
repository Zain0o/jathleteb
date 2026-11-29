import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { BrandLoader } from "./BrandLoader";
import { m, useReducedMotion, useScroll, useTransform } from "motion/react";

export function Reveal({
  children,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduce || matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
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
  }, [reduce, delay]);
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
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end start"],
  });
  const y = useTransform(scrollYProgress, [0, 1], ["0%", "12%"]);
  return (
    <div ref={ref} className="hero-visual">
      <m.img
        ref={portrait}
        onLoad={() => setShowLoader(false)}
        onError={() => setShowLoader(false)}
        style={{ y: reduce ? 0 : y }}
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
