import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { ArrowDownRightIcon } from "@phosphor-icons/react/dist/csr/ArrowDownRight";
import { ArrowUpRightIcon } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { Header } from "./components/Header";
import { HeroImage, Reveal } from "./components/Motion";
import { Programmes } from "./components/Programmes";
import { faqs } from "./data";
import { SocialLinks } from "./components/SocialLinks";
import { TrainingCarousel } from "./components/TrainingCarousel";
import { NotFound } from "./components/NotFound";
import { SiteFooter } from "./components/SiteFooter";
import { PolicyPage } from "./legal/PolicyPage";
import type { PolicyKey } from "./legal/content";

function CampaignActions({ contact = false }: { contact?: boolean }) {
  return (
    <div className="campaign-actions">
      <a className="button button-primary" href="#programmes">
        Find your programme
        <ArrowRightIcon size={18} aria-hidden="true" />
      </a>
      <a
        className="button josh-link"
        href={contact ? "mailto:jathleteb@gmail.com" : "#athlete"}
      >
        <span className="josh-photo" aria-hidden="true" />
        {contact ? "Email Josh" : "Meet Josh"}
        {contact ? (
          <EnvelopeSimpleIcon size={19} aria-hidden="true" />
        ) : (
          <ArrowDownRightIcon size={19} aria-hidden="true" />
        )}
      </a>
    </div>
  );
}

function Hero() {
  return (
    <section id="top" className="hero" aria-labelledby="hero-heading">
      <div className="hero-content">
        <p className="section-label">Build strength. Own your bodyweight.</p>
        <h1 id="hero-heading">
          <span className="hero-line-mask">
            <span className="hero-line">BUILT BY</span>
          </span>
          <span className="hero-line-mask">
            <span className="hero-line accent">THE BASICS.</span>
          </span>
        </h1>
        <p className="hero-description">
          Calisthenics coaching and programmes with Josh.
        </p>
        <CampaignActions />
      </div>
      <SocialLinks className="hero-socials" />
      <HeroImage />
    </section>
  );
}

function Athlete() {
  return (
    <section
      id="athlete"
      className="section athlete-section"
      aria-labelledby="athlete-heading"
    >
      <Reveal className="athlete-photo">
        <img
          src="/images/athlete.webp"
          srcSet="/images/athlete-640.webp 640w, /images/athlete.webp 933w"
          // Rendered width of .athlete-photo: the full column on phones up to
          // its 460px (4:5) height cap, then 0.87 of the two-column grid,
          // capped by the 1720px section.
          sizes="(max-width: 411px) calc(100vw - 44px), (max-width: 767px) 368px, (max-width: 1100px) calc(42.6vw - 21px), (min-width: 1720px) 681px, 39.4vw"
          alt="Josh holding a handstand on outdoor parallel bars"
          width="933"
          height="1400"
          loading="lazy"
          decoding="async"
        />
        <span className="photo-edge" aria-hidden="true" />
      </Reveal>
      <div className="athlete-copy">
        <Reveal>
          <p className="section-label">The athlete</p>
          <h2 id="athlete-heading">
            ATHLETE FIRST.
            <br />
            <span>COACH ALWAYS.</span>
          </h2>
          <p className="biography">
            Josh is a calisthenics athlete and trainer with a passion for
            training that started young. His programmes bring that experience
            into a clear plan: correct form, progressive training, and
            consistent work.
          </p>
        </Reveal>
        <div className="principles">
          <Reveal>
            <p>Strength that carries over.</p>
          </Reveal>
          <Reveal delay={0.06}>
            <p>Progress you can build on.</p>
          </Reveal>
        </div>
        <a href="#coaching" className="button button-outline">
          Train with Josh <ArrowUpRightIcon size={18} aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}

function Training() {
  return (
    <section
      id="training"
      className="section training-section"
      aria-labelledby="training-heading"
    >
      <Reveal>
        <p className="section-label">Training</p>
        <h2 id="training-heading">
          THIS IS THE <span>WORK.</span>
        </h2>
        <p className="section-intro">
          The sessions. The basics. The consistency.
        </p>
      </Reveal>
      <TrainingCarousel />
      <div className="social-rail">
        <p>More of the work.</p>
        <SocialLinks />
      </div>
    </section>
  );
}

function Questions() {
  return (
    <section className="section faq-section" aria-labelledby="faq-heading">
      <Reveal>
        <p className="section-label">FAQs</p>
        <h2 id="faq-heading">
          BEFORE YOU <span>START.</span>
        </h2>
      </Reveal>
      <div className="faq-list">
        {faqs.map((f) => (
          <details key={f.question}>
            <summary>
              {f.question}
              <PlusIcon size={25} aria-hidden="true" />
            </summary>
            <p>{f.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function Contact() {
  return (
    <>
      <section
        className="section contact-section"
        aria-labelledby="contact-heading"
      >
        <Reveal>
          <h2 id="contact-heading">
            YOUR NEXT REP
            <br />
            <span>STARTS HERE.</span>
          </h2>
          <CampaignActions contact />
        </Reveal>
      </section>
    </>
  );
}

export function App({
  notFound = false,
  policy,
}: {
  notFound?: boolean;
  policy?: PolicyKey;
}) {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header notFound={notFound || Boolean(policy)} />
      <main id="main">
        {policy ? (
          <PolicyPage policy={policy} />
        ) : notFound ? (
          <NotFound />
        ) : (
          <>
            <Hero />
            <Athlete />
            <Programmes />
            <Training />
            <Questions />
            <Contact />
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
