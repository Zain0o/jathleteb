import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { ArrowUpRightIcon } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { levels, programmes } from "../data";
import type { Level } from "../data";
import { Reveal } from "./Motion";

function LevelFinder({ onChoose }: { onChoose: (level: Level) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reps, setReps] = useState({ pull: 0, dip: 0, push: 0 });
  const [result, setResult] = useState<Level | null>(null);
  return (
    <>
      <button
        className="text-link"
        onClick={() => {
          setResult(null);
          dialog.current?.showModal();
        }}
      >
        Find your level <ArrowUpRightIcon size={21} />
      </button>
      <dialog
        ref={dialog}
        className="finder-dialog"
        aria-labelledby="finder-title"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current?.close();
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
            setResult(
              reps.pull >= 20 && reps.dip >= 30 && reps.push >= 50
                ? "advanced"
                : reps.pull >= 8 && reps.dip >= 15 && reps.push >= 30
                  ? "intermediate"
                  : "beginner",
            );
          }}
        >
          <div className="rep-inputs">
            {(
              [
                ["pull", "Pull-ups"],
                ["dip", "Dips"],
                ["push", "Push-ups"],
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
                  value={reps[key]}
                  onChange={(e) => {
                    setReps({ ...reps, [key]: Number(e.target.value) });
                    setResult(null);
                  }}
                />
              </label>
            ))}
          </div>
          <button className="button button-primary" type="submit">
            Find my starting point <ArrowRightIcon size={20} />
          </button>
        </form>
        {result && (
          <div className="finder-result" role="status">
            <p>Your coaching starting point</p>
            <h3>{programmes[result].name}</h3>
            <p>{programmes[result].entry}</p>
            <button
              className="text-link"
              onClick={() => {
                onChoose(result);
                dialog.current?.close();
              }}
            >
              See {result} programmes <ArrowUpRightIcon size={20} />
            </button>
          </div>
        )}
        <p className="small-print">
          Based on the published coaching entry requirements. PDF guidelines
          differ. For help choosing,{" "}
          <a href="mailto:jathleteb@gmail.com">ask Josh</a>.
        </p>
      </dialog>
    </>
  );
}

export function Programmes() {
  const [level, setLevel] = useState<Level>("beginner");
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
    setLevel(levels[next]);
    refs.current[next]?.focus();
  }
  return (
    <section
      id="programmes"
      className="section programme-section"
      aria-labelledby="programme-heading"
    >
      <Reveal>
        <h2 id="programme-heading">
          PUT IN THE <span>WORK.</span>
        </h2>
        <p className="section-intro">Your starting point. Your next level.</p>
      </Reveal>
      <div className="level-tabs" role="tablist" aria-label="Programme level">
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
            tabIndex={l === level ? 0 : -1}
            onClick={() => setLevel(l)}
            onKeyDown={(e) => handleKey(e, i)}
          >
            {programmes[l].name}
            <span className="level-number" aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </span>
          </button>
        ))}
      </div>
      <div
        id="programme-panel"
        role="tabpanel"
        aria-labelledby={`tab-${level}`}
        tabIndex={0}
        className="programme-panel"
      >
        <div className="offer-grid">
          <article className="offer offer-coaching">
            <div className="offer-title">
              <h3>12-week coaching</h3>
              <span>{p.lessons} video lessons</span>
            </div>
            <div className="price">
              £250<span> / programme</span>
            </div>
            <p className="offer-description">{p.coachingCopy}</p>
            <ul className="offer-features">
              {[
                "12 weeks of structured progression",
                "Exercise video demonstrations",
                "Nutrition guide",
                "Weekly check-ups",
              ].map((s) => (
                <li key={s}>
                  <CheckIcon size={17} />
                  {s}
                </li>
              ))}
            </ul>
            <div className="entry">
              <span>Starting point</span>
              <p>{p.entry}</p>
            </div>
            <a
              className="button button-primary"
              href={p.coaching}
              target="_blank"
              rel="noopener noreferrer"
            >
              Explore {level} coaching <ArrowUpRightIcon size={22} />
              <span className="sr-only"> (opens Thinkific in a new tab)</span>
            </a>
          </article>
          <article className="offer offer-pdf">
            <div className="offer-title">
              <h3>PDF programme</h3>
              <span>Train at your own pace</span>
            </div>
            <div className="price">
              £25<span> / from</span>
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
            <div className="entry">
              <span>Starting point</span>
              <p>{p.pdfEntry}</p>
            </div>
            <a
              className="button button-outline"
              href={p.pdf}
              target="_blank"
              rel="noopener noreferrer"
            >
              Get {level} PDF <ArrowUpRightIcon size={22} />
              <span className="sr-only"> (opens Sellfy in a new tab)</span>
            </a>
          </article>
        </div>
      </div>
      <div className="programme-bottom">
        <p>Not sure where to start?</p>
        <LevelFinder onChoose={setLevel} />
      </div>
      <p className="small-print price-note">
        Prices in GBP. Check the current price and full details at checkout.
      </p>
    </section>
  );
}
