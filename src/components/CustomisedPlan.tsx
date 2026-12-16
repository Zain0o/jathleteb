import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { checkout, customisedPlan, offerCopy } from "../data";
import { ProgrammePicture } from "../platform/CourseCover";

export function CustomisedPlan() {
  return (
    <article
      id="customised-plan"
      className="offer offer-customised"
      aria-labelledby="customised-heading"
    >
      <div className="course-banner">
        <ProgrammePicture
          kind="personalised"
          sizes="(min-width: 1000px) 33vw, 100vw"
        />
        <div className="offer-title">
          <h3 id="customised-heading">Customised plan</h3>
          <span>Built around you · all levels</span>
        </div>
      </div>
      <div className="offer-body">
        <div className="price">
          £{customisedPlan.price}
          <span> / plan</span>
        </div>
        <p className="offer-description">
          Josh builds a 7-day split around your reps, training days and goals,
          then reviews every plan before it reaches your account.
        </p>
        <ul className="offer-features">
          {customisedPlan.includes.map((item) => (
            <li key={item}>
              <CheckIcon size={17} aria-hidden="true" />
              {item}
            </li>
          ))}
        </ul>
        <a
          className="button button-outline"
          aria-describedby="customised-detail"
          href={checkout.customised}
        >
          {offerCopy.customisedButton}
        </a>
        <p id="customised-detail" className="checkout-detail">
          {offerCopy.customisedDetail}
        </p>
      </div>
    </article>
  );
}
