import { LazyMotion, domAnimation, MotionConfig } from "motion/react";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { ArrowUpRightIcon } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { Header } from "./components/Header";
import { HeroImage, Reveal } from "./components/Motion";
import { Programmes } from "./components/Programmes";
import { faqs } from "./data";
import { SocialLinks } from "./components/SocialLinks";
import { TrainingCarousel } from "./components/TrainingCarousel";
import { NotFound } from "./components/NotFound";
import { BrandMark } from "./components/BrandMark";
import { PolicyLinks } from "./legal/PolicyLinks";
import { PolicyPage } from "./legal/PolicyPage";
import type { PolicyKey } from "./legal/content";

function Hero() {
  return (
    <section id="top" className="hero" aria-labelledby="hero-heading">
      <HeroImage />
      <div className="hero-content">
        <h1 id="hero-heading">
          <span className="hero-line-mask">
            <span className="hero-line">BUILT BY</span>
          </span>
          <span className="hero-line-mask">
            <span className="hero-line accent">THE BASICS.</span>
          </span>
        </h1>
        <p>
          Build strength. Own your bodyweight.
          <br />
          Calisthenics coaching and programmes with Josh.
        </p>
        <div className="hero-actions">
          <a className="button button-primary" href="#programmes">
            Find your programme <ArrowUpRightIcon size={23} />
          </a>
          <a className="text-link" href="#athlete">
            Meet Josh <ArrowRightIcon size={20} />
          </a>
        </div>
      </div>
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
          alt="Josh holding a handstand on outdoor parallel bars"
          width="933"
          height="1400"
          loading="lazy"
        />
        <span className="photo-edge" aria-hidden="true" />
      </Reveal>
      <div className="athlete-copy">
        <Reveal>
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
            <a href="#programmes">
              Strength that carries over.
              <ArrowUpRightIcon size={26} />
            </a>
          </Reveal>
          <Reveal delay={0.06}>
            <a href="#programmes">
              Progress you can build on.
              <ArrowUpRightIcon size={26} />
            </a>
          </Reveal>
        </div>
        <a href="#coaching" className="text-link">
          Train with Josh <ArrowRightIcon size={22} />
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
          <div className="closing-actions">
            <a href="#programmes" className="button button-primary">
              Find your programme <ArrowUpRightIcon size={23} />
            </a>
            <a href="mailto:jathleteb@gmail.com" className="text-link">
              Email Josh <ArrowUpRightIcon size={22} />
            </a>
          </div>
        </Reveal>
      </section>
      <footer className="site-footer">
        <a href="#" className="wordmark" aria-label="Jathleteb home">
          <BrandMark />
        </a>
        <SocialLinks className="footer-socials" />
        <p>© {new Date().getFullYear()} JATHLETEB</p>
        <PolicyLinks />
      </footer>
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
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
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
      </MotionConfig>
    </LazyMotion>
  );
}
