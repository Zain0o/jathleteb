import { InstagramLogoIcon } from "@phosphor-icons/react/dist/csr/InstagramLogo";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { onlineCoaching } from "../data";
import { ActionLabel } from "./ActionLabel";
import { ProgrammePicture } from "../platform/CourseCover";
import "../coaching.css";

export function OnlineCoaching() {
  return (
    <article
      id="coaching"
      className="offer offer-coaching"
      aria-labelledby="coaching-heading"
    >
      <div className="course-banner">
        <ProgrammePicture
          kind="coaching"
          sizes="(min-width: 1000px) 33vw, 100vw"
        />
        <div className="offer-title">
          <h3 id="coaching-heading">Online coaching</h3>
          <span>Personalised · all levels</span>
        </div>
      </div>
      <div className="coaching-prices" aria-label="Online coaching prices">
        <div className="price">
          £{onlineCoaching.fourWeekPrice}
          <span>for 4 weeks</span>
        </div>
        <div className="price">
          £{onlineCoaching.twelveWeekPrice}
          <span>for 12 weeks</span>
        </div>
      </div>
      <p className="offer-description">
        A plan built around your goals, level and lifestyle, with direct support
        from Josh. Separate from the courses and PDF plans.
      </p>
      <ul className="offer-features">
        {onlineCoaching.includes.map((item) => (
          <li key={item}>
            <CheckIcon size={17} aria-hidden="true" />
            {item}
          </li>
        ))}
      </ul>
      <a
        className="button button-primary action-control"
        href={onlineCoaching.enquiryUrl}
        target="_blank"
        rel="noopener noreferrer"
        title="Send COACHING to Josh on Instagram"
      >
        <ActionLabel
          label="Enquire on Instagram"
          detail="Send ‘COACHING’ to Josh"
          icon={<InstagramLogoIcon size={22} />}
        />
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </article>
  );
}
