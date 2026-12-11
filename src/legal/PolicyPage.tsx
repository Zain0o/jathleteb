import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { policies, policyVersion, type PolicyKey } from "./content";
import { PolicyLinks } from "./PolicyLinks";
import "./policies.css";
export function PolicyPage({ policy }: { policy: PolicyKey }) {
  const page = policies[policy];
  return (
    <section className="policy-page section">
      <a className="text-link" href="/">
        <ArrowLeftIcon size={20} aria-hidden="true" />
        Back to JATHLETEB
      </a>
      <p className="policy-kicker">JATHLETEB · UPDATED {policyVersion}</p>
      <h1>{page.title}</h1>
      <p className="policy-intro">{page.intro}</p>
      <PolicyLinks label="Policy documents" />
      <div className="policy-layout">
        <nav aria-label="On this policy page">
          {page.sections.map((s, i) => (
            <a key={s.title} href={"#policy-" + i}>
              {s.title}
            </a>
          ))}
        </nav>
        <div>
          {page.sections.map((s, i) => (
            <section key={s.title} id={"policy-" + i}>
              <h2>{s.title}</h2>
              {s.paragraphs.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </section>
          ))}
          <p className="policy-contact">
            Questions?{" "}
            <a href="mailto:jathleteb@gmail.com">jathleteb@gmail.com</a>
          </p>
        </div>
      </div>
    </section>
  );
}
