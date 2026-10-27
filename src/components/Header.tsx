import { useRef } from "react";
import { ArrowUpRightIcon } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { ListIcon } from "@phosphor-icons/react/dist/csr/List";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";

const nav = [
  { href: "#athlete", label: "The athlete" },
  { href: "#programmes", label: "Programmes" },
  { href: "#training", label: "Training" },
];

export function Header() {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();
  return (
    <>
      <header className="site-header">
        <a className="wordmark" href="#" aria-label="Jathleteb home">
          JATHLETEB<span aria-hidden="true">.</span>
        </a>
        <nav className="desktop-nav" aria-label="Main navigation">
          {nav.map((n) => (
            <a key={n.href} href={n.href}>
              {n.label}
            </a>
          ))}
        </nav>
        <div className="header-actions">
          <a href="#programmes" className="button button-outline header-cta">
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
            <a href={n.href} key={n.href} onClick={close}>
              {n.label}
              <ArrowUpRightIcon />
            </a>
          ))}
        </nav>
        <a href="#programmes" className="button button-primary" onClick={close}>
          Train with Josh <ArrowUpRightIcon />
        </a>
      </dialog>
    </>
  );
}
