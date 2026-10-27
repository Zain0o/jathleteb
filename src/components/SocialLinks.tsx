import { InstagramLogoIcon } from "@phosphor-icons/react/dist/csr/InstagramLogo";
import { TiktokLogoIcon } from "@phosphor-icons/react/dist/csr/TiktokLogo";
import { YoutubeLogoIcon } from "@phosphor-icons/react/dist/csr/YoutubeLogo";
import { socials } from "../data";

const logos = [InstagramLogoIcon, TiktokLogoIcon, YoutubeLogoIcon];

export function SocialLinks({ className = "" }: { className?: string }) {
  return (
    <div className={`social-logos ${className}`}>
      {socials.map((social, index) => {
        const Logo = logos[index];
        return (
          <a
            key={social.name}
            href={social.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${social.name} (opens in a new tab)`}
            title={social.name}
          >
            <Logo
              size={25}
              weight={social.name === "Instagram" ? "regular" : "fill"}
              aria-hidden="true"
            />
          </a>
        );
      })}
    </div>
  );
}
