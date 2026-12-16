import { clickedBackdrop } from "./dialogBackdrop";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { ChatCircleTextIcon } from "@phosphor-icons/react/dist/csr/ChatCircleText";
import { ChartBarIcon } from "@phosphor-icons/react/dist/csr/ChartBar";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { CourseCover, ProgrammePicture } from "../platform/CourseCover";
import {
  checkout,
  coursePrice,
  customisedPlan,
  onlineCoaching,
  levelForReps,
  levels,
  offerCopy,
  pdfPrice,
  programmes,
} from "../data";
import type { Level } from "../data";
import { Reveal } from "./Motion";
import { OnlineCoaching } from "./OnlineCoaching";
import { CustomisedPlan } from "./CustomisedPlan";
import { BrandLoader } from "./BrandLoader";
const ProgrammePreview = lazy(
  () => import("./programme-preview/ProgrammePreview"),
);

function LevelFinder({ onChoose }: { onChoose: (level: Level) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<Level | null>(null);
  return (
    <>
      <button
        className="button button-primary"
        aria-haspopup="dialog"
        onClick={() => {
          setResult(null);
          dialog.current?.showModal();
        }}
      >
        <ChartBarIcon size={18} aria-hidden="true" /> Find your level
      </button>
      <dialog
        ref={dialog}
        className="finder-dialog"
        aria-labelledby="finder-title"
        onClick={(e) => {
          if (clickedBackdrop(e)) dialog.current?.close();
        }}
      >
        <button
          className="icon-button dialog-close"
          aria-label="Close level finder"
          onClick={() => dialog.current?.close()}
        >
          <XIcon size={26} />
        </button>
        <h2 id="finder-title">
          FIND YOUR
          <br />
          <span>STARTING POINT.</span>
        </h2>
        <p>How many clean repetitions can you currently do in a set?</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            setResult(
              levelForReps({
                pullups: Number(fields.get("pullups")),
                dips: Number(fields.get("dips")),
                pushups: Number(fields.get("pushups")),
                muscleups: Number(fields.get("muscleups")),
              }),
            );
          }}
        >
          <div className="rep-inputs">
            {(
              [
                ["pullups", "Pull-ups"],
                ["dips", "Dips"],
                ["pushups", "Push-ups"],
                ["muscleups", "Muscle-ups"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} htmlFor={`reps-${key}`}>
                {label}
                <input
                  id={`reps-${key}`}
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="500"
                  required
                  name={key}
                  defaultValue={0}
                  onChange={() => setResult(null)}
                />
              </label>
            ))}
          </div>
          <button className="button button-primary" type="submit">
            Find my starting point
          </button>
        </form>
        {result && (
          <div className="finder-result" role="status">
            <p>Your programme starting point</p>
            <h3>{programmes[result].name}</h3>
            <p>{programmes[result].entry}</p>
            <button
              className="text-link"
              onClick={() => {
                dialog.current?.close();
                onChoose(result);
              }}
            >
              See {result} programmes
            </button>
          </div>
        )}
        <p className="small-print">
          Most of your four answers decide your level, and a tie goes to the
          lower level. Personalised online coaching and the customised plan are
          available at every level. For help choosing,{" "}
          <a href="mailto:jathleteb@gmail.com">ask Josh</a>.
        </p>
      </dialog>
    </>
  );
}

const programmeOptions = [
  {
    kind: "12-week",
    target: "course",
    name: "12-week course",
    price: `£${coursePrice}`,
    detail: "Free preview",
  },
  {
    kind: "pdf",
    target: "pdf",
    name: "PDF programme",
    price: `From £${pdfPrice}`,
  },
  {
    kind: "coaching",
    target: "coaching",
    name: "Online coaching",
    price: `From £${onlineCoaching.fourWeekPrice}`,
  },
  {
    kind: "personalised",
    target: "customised-plan",
    name: "Customised plan",
    price: `£${customisedPlan.price}`,
  },
] as const;

function ProgrammeIndex({ level }: { level: Level }) {
  return (
    <nav className="programme-index" aria-label="Compare programmes">
      {programmeOptions.map((option) => (
        <a key={option.kind} href={`#${option.target}`}>
          <span className="index-photo" aria-hidden="true">
            <ProgrammePicture kind={option.kind} level={level} sizes="84px" />
          </span>
          <span className="index-name">
            {option.name}
            {"detail" in option && <small>{option.detail}</small>}
          </span>
          <span className="index-price">{option.price}</span>
        </a>
      ))}
    </nav>
  );
}

export function Programmes() {
  const [level, setLevel] = useState<Level>("beginner");
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewTrigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const requested = new URLSearchParams(location.search).get("preview");
    if (levels.includes(requested as Level)) {
      setLevel(requested as Level);
      setPreviewOpen(true);
    }
  }, []);
  function openPreview(trigger: HTMLButtonElement) {
    previewTrigger.current = trigger;
    const url = new URL(location.href);
    url.searchParams.set("preview", level);
    history.replaceState({}, "", url);
    setPreviewOpen(true);
  }
  function closePreview() {
    setPreviewOpen(false);
    const url = new URL(location.href);
    url.searchParams.delete("preview");
    history.replaceState({}, "", url);
    requestAnimationFrame(() =>
      previewTrigger.current?.focus({ preventScroll: true }),
    );
  }
  const [tabInput, setTabInput] = useState<"pointer" | "keyboard">("keyboard");
  const p = programmes[level];
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  function handleKey(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (e.key === "ArrowRight") next = (index + 1) % 3;
    else if (e.key === "ArrowLeft") next = (index + 2) % 3;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = 2;
    else return;
    e.preventDefault();
    setTabInput("keyboard");
    setLevel(levels[next]);
    refs.current[next]?.focus();
  }
  return (
    <section
      id="programmes"
      className="section programme-section"
      aria-labelledby="programme-heading"
    >
      <Reveal className="programme-header">
        <div>
          <p className="section-label">Programmes</p>
          <h2 id="programme-heading">
            WAYS TO <span>TRAIN.</span>
          </h2>
          <p>Follow a course, train from a PDF or work directly with Josh.</p>
          <div className="programme-intro">
            <LevelFinder
              onChoose={(next) => {
                setTabInput("keyboard");
                setLevel(next);
                refs.current[levels.indexOf(next)]?.focus();
              }}
            />
            <a className="button button-outline" href="/learn/assistant">
              <ChatCircleTextIcon size={18} aria-hidden="true" />
              Ask a question
            </a>
          </div>
        </div>
        <ProgrammeIndex level={level} />
      </Reveal>
      <div className="programme-level" id="course">
        <div>
          <p className="level-caption">Course &amp; PDF level</p>
          <div
            className="level-tabs"
            role="tablist"
            aria-label="Programme level"
            data-input={tabInput}
          >
            {levels.map((l, i) => (
              <button
                key={l}
                id={`tab-${l}`}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                role="tab"
                aria-selected={l === level}
                aria-controls="programme-panel"
                aria-describedby={l === level ? "entry" : undefined}
                tabIndex={l === level ? 0 : -1}
                onClick={(event) => {
                  setTabInput(event.detail > 0 ? "pointer" : "keyboard");
                  setLevel(l);
                }}
                onKeyDown={(e) => handleKey(e, i)}
              >
                <span aria-hidden="true" className="level-mark">
                  {levels.map((step, n) => (
                    <i key={step} data-filled={n <= i} />
                  ))}
                </span>
                {programmes[l].name}
              </button>
            ))}
          </div>
        </div>
        <div className="entry" id="entry">
          <p className="level-caption">Typical reps per set</p>
          <p>{p.entry}</p>
        </div>
      </div>
      <div className="offers-layout">
        <div
          id="programme-panel"
          role="tabpanel"
          aria-labelledby={`tab-${level}`}
          tabIndex={0}
          className="programme-panel"
        >
          <div className="offer-grid">
            <article className="offer offer-course">
              <div className="course-banner">
                <CourseCover
                  course={{
                    title: p.name,
                    image: `/images/course-${level}-court-1280.webp`,
                  }}
                  sizes="(min-width: 1000px) 33vw, (min-width: 768px) 50vw, 100vw"
                />
                <div className="offer-title">
                  <h3>{p.name} course</h3>
                  <span>{p.lessons} video lessons</span>
                </div>
              </div>
              <div className="price">
                £{coursePrice}
                <span> / course</span>
              </div>
              <p className="offer-description">{p.coachingCopy}</p>
              <ul className="offer-features">
                {[
                  "12 weeks of structured progression",
                  "Exercise video demonstrations",
                  "Course resources and nutrition guide",
                ].map((s) => (
                  <li key={s}>
                    <CheckIcon size={17} />
                    {s}
                  </li>
                ))}
              </ul>
              <button
                className="button button-primary"
                type="button"
                aria-haspopup="dialog"
                aria-describedby="sample-detail"
                onClick={(e) => openPreview(e.currentTarget)}
              >
                Preview {level} course
              </button>
              <p id="sample-detail" className="checkout-detail">
                Free sample lessons and progress tracking
              </p>
            </article>
            <article className="offer offer-pdf" id="pdf">
              <div className="course-banner">
                <ProgrammePicture
                  kind="pdf"
                  level={level}
                  sizes="(min-width: 1000px) 33vw, (min-width: 768px) 50vw, 100vw"
                />
                <div className="offer-title">
                  <h3>PDF programme</h3>
                  <span>{p.name} · Self-paced</span>
                </div>
              </div>
              <div className="pdf-price">
                <div className="price">
                  <span className="price-from">From </span>£{pdfPrice}
                </div>
                <a href="#course" className="change-level">
                  Change level
                </a>
              </div>
              <p className="offer-description">{p.pdfCopy}</p>
              <ul className="offer-features">
                <li>
                  <CheckIcon size={17} />
                  Downloadable training plan
                </li>
                <li>
                  <CheckIcon size={17} />
                  Standalone PDF
                </li>
              </ul>
              <a
                className="button button-outline"
                aria-describedby="pdf-detail"
                href={checkout.catalogue(level)}
              >
                {offerCopy.pdfButton}
              </a>
              <p id="pdf-detail" className="checkout-detail">
                {offerCopy.pdfDetail(p.name)}
              </p>
            </article>
          </div>
        </div>
        <OnlineCoaching />
        <CustomisedPlan />
      </div>
      <p className="small-print price-note">
        Courses are £{coursePrice} each. The learning platform currently uses
        free, labelled sample lessons while final course content is prepared.{" "}
        {offerCopy.priceNote.before}{" "}
        <a href={checkout.catalogue()}>learning platform</a>
        {offerCopy.priceNote.after} For a plan built around you, explore{" "}
        <a href="#coaching">personalised online coaching</a>.
      </p>
      {previewOpen && (
        <Suspense
          fallback={<BrandLoader label="Loading the programme preview" />}
        >
          <ProgrammePreview level={level} onClose={closePreview} />
        </Suspense>
      )}
    </section>
  );
}
