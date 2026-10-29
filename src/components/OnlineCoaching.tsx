import { ArrowUpRightIcon } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { onlineCoaching } from "../data";
import { Reveal } from "./Motion";
import "../coaching.css";

export function OnlineCoaching() {
  return (
    <section
      id="coaching"
      className="section coaching-section"
      aria-labelledby="coaching-heading"
    >
      <div className="coaching-layout">
        <Reveal className="coaching-intro">
          <p className="coaching-eyebrow">Personalised online coaching</p>
          <h2 id="coaching-heading">
            YOUR GOALS.
            <br />
            <span>YOUR COACH.</span>
          </h2>
          <p className="section-intro">
            A plan built around you. Support from Josh.
          </p>
          <p className="coaching-description">
            {onlineCoaching.focus} Personalised training around your goals,
            current level and lifestyle, with feedback to keep you progressing.
          </p>
          <p className="coaching-description">
            For beginners through advanced athletes. Build muscle and strength,
            learn calisthenics skills and work towards sustainable progress.
          </p>
          <p className="small-print">
            A separate service from the Beginner, Intermediate and Advanced
            courses.
          </p>
        </Reveal>
        <article
          className="offer offer-coaching"
          aria-label="Personalised online coaching offer"
        >
          <div className="offer-title">
            <h3>Online coaching</h3>
            <span>Work directly with Josh</span>
          </div>
          <div className="coaching-prices" aria-label="Online coaching prices">
            <div className="price">
              £{onlineCoaching.monthlyPrice}
              <span>per month</span>
            </div>
            <div className="price">
              £{onlineCoaching.twelveWeekPrice}
              <span>for 12 weeks</span>
            </div>
          </div>
          <ul className="offer-features">
            {onlineCoaching.includes.map((item) => (
              <li key={item}>
                <CheckIcon size={17} aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
          <a
            className="button button-primary"
            href={onlineCoaching.enquiryUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            DM COACHING <ArrowUpRightIcon size={22} aria-hidden="true" />
            <span className="sr-only"> on Instagram (opens in a new tab)</span>
          </a>
          <p className="small-print coaching-enquiry-note">
            Message Josh to enquire about coaching.
          </p>
        </article>
      </div>
    </section>
  );
}
