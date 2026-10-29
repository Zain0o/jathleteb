import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { BrandMark } from "./BrandMark";
import { ArrowUpRightIcon } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { SocialLinks } from "./SocialLinks";

export function NotFound() {
  return (
    <>
      <section className="not-found" aria-labelledby="notfound-heading">
        <div className="not-found-code" aria-hidden="true">
          <span>4</span>
          <span>0</span>
          <span>4</span>
        </div>
        <div className="not-found-content">
          <p className="not-found-label">404 / Page not found</p>
          <h1 id="notfound-heading">
            LOST YOUR
            <br />
            <span>FORM?</span>
          </h1>
          <p>
            This page isn’t here.
            <br />
            Let’s get you back to the basics.
          </p>
          <div className="not-found-actions">
            <a href="/" className="button button-primary">
              <ArrowLeftIcon size={22} />
              Go home
            </a>
            <a href="/#training" className="text-link">
              Back to training
              <ArrowUpRightIcon size={22} />
            </a>
          </div>
        </div>
      </section>
      <footer className="site-footer">
        <a href="/" className="wordmark" aria-label="Jathleteb home">
          <BrandMark />
        </a>
        <SocialLinks className="footer-socials" />
        <p>© {new Date().getFullYear()} JATHLETEB</p>
      </footer>
    </>
  );
}
