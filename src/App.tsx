import { LazyMotion, domAnimation, MotionConfig } from "motion/react";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { ArrowUpRightIcon } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { Header } from "./components/Header";
import { HeroImage, Reveal } from "./components/Motion";
import { Programmes } from "./components/Programmes";
import { faqs, socials } from "./data";

function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-heading">
      <HeroImage />
      <div className="hero-content">
        <h1 id="hero-heading">
          <span className="hero-line">BUILT BY</span>
          <span className="hero-line accent">THE BASICS.</span>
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
        <a href="#programmes" className="text-link">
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
      <div className="training-grid">
        {[
          {
            src: "training-6.webp",
            alt: "Josh training dips on outdoor parallel bars",
            caption: "Bodyweight strength",
          },
          {
            src: "hero.webp",
            alt: "Josh standing with his arms crossed at the calisthenics bars",
            caption: "Built at the bars",
          },
          {
            src: "training-2.webp",
            alt: "Josh at the outdoor training court",
            caption: "Training, on repeat",
          },
        ].map((photo, i) => (
          <Reveal
            key={photo.src}
            className={`training-shot shot-${i}`}
            delay={i * 0.07}
          >
            <figure>
              <div className="training-frame">
                <img
                  src={`/images/${photo.src}`}
                  alt={photo.alt}
                  width="1000"
                  height="1000"
                  loading="lazy"
                />
              </div>
              <figcaption>{photo.caption}</figcaption>
            </figure>
          </Reveal>
        ))}
      </div>
      <div className="social-rail">
        <p>More of the work.</p>
        {socials.map((s) => (
          <a
            key={s.name}
            href={s.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {s.name}
            <ArrowUpRightIcon size={20} />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ))}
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
          JATHLETEB<span>.</span>
        </a>
        <div className="footer-socials">
          {socials.map((s) => (
            <a
              href={s.url}
              key={s.name}
              target="_blank"
              rel="noopener noreferrer"
            >
              {s.name}
            </a>
          ))}
        </div>
        <p>© {new Date().getFullYear()} JATHLETEB</p>
      </footer>
    </>
  );
}

export function App() {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <Header />
        <main id="main">
          <Hero />
          <Athlete />
          <Programmes />
          <Training />
          <Questions />
          <Contact />
        </main>
      </MotionConfig>
    </LazyMotion>
  );
}
