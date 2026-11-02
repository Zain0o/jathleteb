import { InstagramLogoIcon } from "@phosphor-icons/react/dist/csr/InstagramLogo";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { onlineCoaching } from "../data";
import "../coaching.css";

export function OnlineCoaching() {
  return (
    <article
      id="coaching"
      className="offer offer-coaching"
      aria-labelledby="coaching-heading"
    >
      <div className="offer-title">
        <h3 id="coaching-heading">Online coaching</h3>
        <span>Personalised · all levels</span>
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
        className="button button-primary"
        href={onlineCoaching.enquiryUrl}
        target="_blank"
        rel="noopener noreferrer"
        title="Send COACHING to Josh on Instagram"
      >
        <InstagramLogoIcon size={21} aria-hidden="true" />
        Enquire on Instagram
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </article>
  );
}
