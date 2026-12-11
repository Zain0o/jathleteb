import { clickedBackdrop } from "./dialogBackdrop";
import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import type { CarouselApi } from "./react-bits/FlexCarousel";
import { trainingPhotos } from "../data";

const FlexCarousel = lazy(() => import("./react-bits/FlexCarousel"));

class CarouselBoundary extends Component<
  { children: ReactNode; onError: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

// From 768px the static cards start at the section's content edge, in line
// with the heading; narrower screens centre one card at a time.
const startAligned = () => matchMedia("(min-width: 768px)").matches;
function cardScroll(track: HTMLElement, card: HTMLElement) {
  if (startAligned())
    return (
      card.offsetLeft -
      (Number.parseFloat(getComputedStyle(track).scrollPaddingInlineStart) || 0)
    );
  return card.offsetLeft - track.clientWidth / 2 + card.clientWidth / 2;
}

function clampScroll(track: HTMLElement, left: number) {
  return Math.min(Math.max(left, 0), track.scrollWidth - track.clientWidth);
}

export function TrainingCarousel() {
  const shell = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const api = useRef<CarouselApi | null>(null);
  const lightbox = useRef<HTMLDialogElement>(null);
  const [seen, setSeen] = useState(false);
  const [reduce, setReduce] = useState(true);
  const [compact, setCompact] = useState(false);
  const [phase, setPhase] = useState<"pending" | "enhanced" | "static">(
    "pending",
  );
  const [active, setActive] = useState(0);
  // Card the buttons or arrow keys asked for while the track scrolls to it.
  // Scroll events during that scroll must not overwrite the announced card.
  const requested = useRef<number | null>(null);
  const [viewed, setViewed] = useState(0);
  // The closed lightbox renders no <img>, so its photo is only fetched once
  // someone opens it instead of competing with the hero on first load.
  const [lightboxOpen, setLightboxOpen] = useState(false);
  // Set when the static track holds focus as the enhanced carousel takes
  // over; the track then becomes inert and focus must move with it.
  const moveFocus = useRef(false);
  const onError = useCallback(() => {
    api.current = null;
    setPhase("static");
  }, []);
  const onReady = useCallback((handle: CarouselApi) => {
    api.current = handle;
  }, []);
  const onReveal = useCallback(() => {
    moveFocus.current = Boolean(
      track.current?.contains(document.activeElement),
    );
    setPhase("enhanced");
  }, []);

  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const narrow = matchMedia("(max-width: 600px) and (min-height: 601px)");
    const updateSize = () => setCompact(narrow.matches);
    updateSize();
    narrow.addEventListener("change", updateSize);
    const update = () => {
      setReduce(media.matches);
      if (media.matches) {
        api.current = null;
        setPhase("pending");
      }
    };
    update();
    media.addEventListener("change", update);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { rootMargin: "180px" },
    );
    if (shell.current) observer.observe(shell.current);
    return () => {
      media.removeEventListener("change", update);
      narrow.removeEventListener("change", updateSize);
      observer.disconnect();
    };
  }, []);

  const enhanced = !reduce && phase === "enhanced";
  useEffect(() => {
    if (!enhanced || !moveFocus.current) return;
    moveFocus.current = false;
    shell.current
      ?.querySelector<HTMLElement>(".flex-carousel")
      ?.focus({ preventScroll: true });
  }, [enhanced]);
  function goTo(index: number) {
    const next = (index + trainingPhotos.length) % trainingPhotos.length;
    if (enhanced && api.current) {
      api.current.goTo(next);
      return;
    }
    const el = track.current?.children[next] as HTMLElement | undefined;
    if (el && track.current) {
      const target = clampScroll(track.current, cardScroll(track.current, el));
      // Near the end several start-aligned cards share the last scroll
      // position, so stepping between them does not move the track.
      requested.current =
        Math.abs(track.current.scrollLeft - target) > 2 ? next : null;
      track.current.scrollTo({
        left: target,
        behavior: reduce ? "instant" : "smooth",
      });
    }
    setActive(next);
  }
  function step(delta: 1 | -1) {
    if (enhanced && api.current) {
      if (delta > 0) api.current.next();
      else api.current.previous();
      return;
    }
    // Every press moves one card and wraps at either end, so the announced
    // position reaches every photo even where the track itself cannot move.
    goTo(active + delta);
  }

  function syncActive() {
    const el = track.current;
    if (enhanced || !el) return;
    const pending = requested.current;
    if (pending !== null) {
      const card = el.children[pending] as HTMLElement | undefined;
      const target = card ? clampScroll(el, cardScroll(el, card)) : 0;
      if (Math.abs(el.scrollLeft - target) > 2) return;
      requested.current = null;
      return;
    }
    // At the end, keep a trailing card that was stepped to rather than
    // snapping the announcement back to the first card at that edge.
    const max = el.scrollWidth - el.clientWidth;
    const current = el.children[active] as HTMLElement | undefined;
    if (
      current &&
      el.scrollLeft >= max - 2 &&
      cardScroll(el, current) >= max - 2
    )
      return;
    let closest = 0;
    let distance = Infinity;
    Array.from(el.children).forEach((child, index) => {
      const d = Math.abs(cardScroll(el, child as HTMLElement) - el.scrollLeft);
      if (d < distance) {
        closest = index;
        distance = d;
      }
    });
    setActive(closest);
  }

  return (
    <div
      ref={shell}
      className="carousel-shell"
      data-enhanced={enhanced ? "true" : "false"}
    >
      <div className="carousel-stage">
        <div
          className="carousel-static-track"
          ref={track}
          role="region"
          aria-label="Josh’s training photos"
          aria-roledescription="carousel"
          aria-hidden={enhanced}
          inert={enhanced}
          tabIndex={enhanced ? -1 : 0}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") {
              e.preventDefault();
              step(1);
            }
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              step(-1);
            }
          }}
          onPointerDown={() => (requested.current = null)}
          onWheel={() => (requested.current = null)}
          onTouchStart={() => (requested.current = null)}
          onFocus={() => (requested.current = null)}
          onScroll={syncActive}
          onScrollEnd={() => {
            // Covers a smooth scroll cut short by focus, resizing or the
            // browser, so the label never stays on an unreached card.
            requested.current = null;
            syncActive();
          }}
        >
          {trainingPhotos.map((photo, index) => (
            <a
              className="carousel-static-photo"
              href={photo.full}
              key={photo.src}
              aria-label={`View ${photo.title}`}
              onClick={(e) => {
                e.preventDefault();
                setViewed(index);
                setLightboxOpen(true);
                lightbox.current?.showModal();
              }}
            >
              <img
                src={photo.src}
                srcSet={`${photo.src} ${photo.srcWidth}w, ${photo.full} ${photo.width}w`}
                // Cards cover a box up to 320 x 365 CSS px (310 px tall on
                // phones), so a square photo is drawn up to that height wide.
                sizes="(max-width: 767px) 310px, 365px"
                alt={photo.alt}
                width={photo.width}
                height={photo.height}
                loading="lazy"
                decoding="async"
              />
              <span>{photo.title}</span>
            </a>
          ))}
        </div>
        {seen && !reduce && phase !== "static" && (
          <div className="carousel-engine">
            <CarouselBoundary onError={onError}>
              <Suspense fallback={null}>
                <FlexCarousel
                  items={trainingPhotos}
                  preset="liquid"
                  intro="rise"
                  cardHeight={compact ? 0.64 : 0.5}
                  gap={12}
                  squeeze={0.2}
                  focusOnClick
                  captions
                  captureWheel={false}
                  onReady={onReady}
                  onReveal={onReveal}
                  onError={onError}
                  onChange={setActive}
                />
              </Suspense>
            </CarouselBoundary>
          </div>
        )}
        <button
          className="icon-button carousel-close"
          aria-label="Close expanded photo"
          onClick={() => api.current?.close()}
        >
          <XIcon size={23} />
        </button>
      </div>
      <div className="carousel-controls">
        <p className="carousel-hint">
          {enhanced
            ? "Drag to explore. Click to get closer."
            : "Swipe through the sessions."}
        </p>
        <div className="carousel-buttons">
          <button
            className="icon-button"
            aria-label="Previous training photo"
            onClick={() => step(-1)}
          >
            <ArrowLeftIcon size={23} />
          </button>
          <button
            className="icon-button"
            aria-label="Next training photo"
            onClick={() => step(1)}
          >
            <ArrowRightIcon size={23} />
          </button>
        </div>
      </div>
      <p className="sr-only" aria-live={enhanced ? "off" : "polite"}>
        {trainingPhotos[active]?.title}, {active + 1} of {trainingPhotos.length}
      </p>
      <dialog
        ref={lightbox}
        className="photo-dialog"
        aria-label={trainingPhotos[viewed].title}
        onClose={() => setLightboxOpen(false)}
        onClick={(e) => {
          if (clickedBackdrop(e)) lightbox.current?.close();
        }}
      >
        <button
          className="icon-button"
          aria-label="Close training photo"
          onClick={() => lightbox.current?.close()}
        >
          <XIcon size={27} />
        </button>
        {lightboxOpen && (
          <img
            src={trainingPhotos[viewed].full}
            alt={trainingPhotos[viewed].alt}
            decoding="async"
          />
        )}
        <p>{trainingPhotos[viewed].title}</p>
      </dialog>
    </div>
  );
}
