import { BrandMark } from "./BrandMark";
import { SocialLinks } from "./SocialLinks";
import { PolicyLinks } from "../legal/PolicyLinks";
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <a href="/" className="wordmark" aria-label="Jathleteb home">
        <BrandMark />
      </a>
      <SocialLinks className="footer-socials" />
      <p>© {new Date().getFullYear()} JATHLETEB</p>
      <PolicyLinks />
    </footer>
  );
}
