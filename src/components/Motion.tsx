import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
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

const portraits = [
  {
    src: "/images/hero.avif",
    srcSet:
      "/images/hero-small.avif 640w, /images/hero-medium.avif 800w, /images/hero.avif 1200w",
    alt: "Josh with arms crossed at the outdoor calisthenics bars",
  },
  {
    src: "/images/programme-12-week-advanced-1200.webp",
    srcSet:
      "/images/programme-12-week-advanced-640.webp 640w, /images/programme-12-week-advanced-1200.webp 1200w",
    alt: "Josh standing in the outdoor training cage",
  },
  {
    src: "/images/programme-pdf-intermediate-1200.webp",
    srcSet:
      "/images/programme-pdf-intermediate-640.webp 640w, /images/programme-pdf-intermediate-1200.webp 1200w",
    alt: "Josh at the top of a pull-up, seen from behind",
  },
];

export function HeroImage() {
  const [index, setIndex] = useState(0);
  const photo = portraits[index];
  const step = (by: number) =>
    setIndex((current) => (current + by + portraits.length) % portraits.length);
  const portrait = useRef<HTMLImageElement>(null);
  const photoFrame = useRef<HTMLDivElement>(null);
  const [showLoader, setShowLoader] = useState(false);
  useEffect(() => {
    const image = portrait.current;
    if (!image || image.complete) {
      setShowLoader(false);
      return;
    }
    const timer = window.setTimeout(() => setShowLoader(!image.complete), 250);
    return () => window.clearTimeout(timer);
  }, [index]);
  const ref = useRef<HTMLDivElement>(null);
  // The photo and graphic move together by up to 12% of the visible height while
  // the hero scrolls from the top of the viewport until its bottom edge
  // reaches it. The CSS `scale` property is separate, so it is unaffected.
  useEffect(() => {
    const visual = ref.current;
    const image = photoFrame.current;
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
        ? `translateY(${progress * height * 0.12}px)`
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
    <>
      <div ref={ref} className="hero-visual" data-photo={index}>
        <div ref={photoFrame} className="hero-frame">
          <img
            ref={portrait}
            onLoad={() => setShowLoader(false)}
            onError={() => setShowLoader(false)}
            {...photo}
            sizes="(max-width: 767px) 124vw, (min-width: 1360px) 1200px, max(88vw, 90svh)"
            width="1200"
            height={index === 0 ? 1800 : 800}
            fetchPriority="high"
          />
        </div>
        <div className="hero-fade" />
        {showLoader && (
          <div className="hero-loading">
            <BrandLoader label="Loading portrait…" />
          </div>
        )}
      </div>
      <div
        className="portrait-controls"
        role="group"
        aria-label="Athlete photos"
      >
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          Photo {index + 1} of {portraits.length}. {photo.alt}
        </span>
        <span className="portrait-count" aria-hidden="true">
          <b>0{index + 1}</b>
          <span>
            <i
              style={{ width: ((index + 1) / portraits.length) * 100 + "%" }}
            />
          </span>
          0{portraits.length}
        </span>
        <button
          type="button"
          aria-label="Previous athlete photo"
          onClick={() => step(-1)}
        >
          <ArrowLeftIcon size={20} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Next athlete photo"
          onClick={() => step(1)}
        >
          <ArrowRightIcon size={20} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
