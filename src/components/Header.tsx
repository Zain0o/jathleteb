import { useEffect, useRef, useState } from "react";
import { ArrowUpRightIcon } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { ListIcon } from "@phosphor-icons/react/dist/csr/List";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";

const nav = [
  { href: "#athlete", label: "The athlete" },
  { href: "#programmes", label: "Programmes" },
  { href: "#training", label: "Training" },
];

export function Header({ notFound = false }: { notFound?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const header = useRef<HTMLElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const base = notFound ? "/" : "";
  useEffect(() => {
    if (notFound) return;
    let observer: IntersectionObserver | undefined;
    const observe = () => {
      observer?.disconnect();
      const inset = Math.min(
        header.current?.offsetHeight ?? 90,
        innerHeight * 0.4,
      );
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries)
            if (entry.isIntersecting)
              setActive(
                entry.target.id === "top" ? null : `#${entry.target.id}`,
              );
        },
        { rootMargin: `-${inset}px 0px -35% 0px`, threshold: 0 },
      );
      document
        .querySelectorAll("#top, #athlete, #programmes, #training")
        .forEach((el) => observer?.observe(el));
    };
    const resize = new ResizeObserver(observe);
    if (header.current) resize.observe(header.current);
    window.addEventListener("resize", observe);
    observe();
    return () => {
      observer?.disconnect();
      resize.disconnect();
      window.removeEventListener("resize", observe);
    };
  }, [notFound]);
  const close = () => dialog.current?.close();
  return (
    <>
      <header className="site-header" ref={header}>
        <a
          className="wordmark"
          href={notFound ? "/" : "#top"}
          aria-label="Jathleteb home"
        >
          JATHLETEB<span aria-hidden="true">.</span>
        </a>
        <nav className="desktop-nav" aria-label="Main navigation">
          {nav.map((n, index) => (
            <a
              key={n.href}
              href={`${base}${n.href}`}
              aria-current={active === n.href ? "location" : undefined}
              style={{ animationDelay: `${140 + index * 65}ms` }}
              onClick={() => setActive(n.href)}
            >
              <span className="nav-label">
                <span>{n.label}</span>
                <span aria-hidden="true">{n.label}</span>
              </span>
            </a>
          ))}
        </nav>
        <div className="header-actions">
          <a
            href={`${base}#programmes`}
            className="button button-outline header-cta"
          >
            Train with Josh <ArrowUpRightIcon size={17} />
          </a>
          <button
            className="icon-button menu-toggle"
            aria-label="Open navigation"
            onClick={() => dialog.current?.showModal()}
          >
            <ListIcon size={25} />
          </button>
        </div>
      </header>
      <dialog ref={dialog} className="menu-dialog" aria-label="Navigation">
        <div className="menu-top">
          <span className="wordmark">JATHLETEB.</span>
          <button
            className="icon-button"
            onClick={close}
            aria-label="Close navigation"
          >
            <XIcon size={28} />
          </button>
        </div>
        <nav aria-label="Mobile navigation">
          {nav.map((n) => (
            <a href={`${base}${n.href}`} key={n.href} onClick={close}>
              {n.label}
              <ArrowUpRightIcon />
            </a>
          ))}
        </nav>
        <a
          href={`${base}#programmes`}
          className="button button-primary"
          onClick={close}
        >
          Train with Josh <ArrowUpRightIcon />
        </a>
      </dialog>
    </>
  );
}
