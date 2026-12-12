import { useEffect, useRef, useState } from "react";
import { BrandMark } from "./BrandMark";
import { UserCircleIcon } from "@phosphor-icons/react/dist/csr/UserCircle";

const nav = [
  { href: "#athlete", label: "The athlete" },
  { href: "#programmes", label: "Programmes" },
  { href: "#training", label: "Training" },
];

export function Header({ notFound = false }: { notFound?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const header = useRef<HTMLElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const dismissAnimation = useRef<Animation | null>(null);
  const base = notFound ? "/" : "";
  useEffect(() => {
    if (notFound) return;
    const bar = header.current;
    const updateBackdrop = () =>
      bar?.toggleAttribute("data-scrolled", scrollY > 8);
    updateBackdrop();
    window.addEventListener("scroll", updateBackdrop, { passive: true });
    let observer: IntersectionObserver | undefined;
    const observe = () => {
      observer?.disconnect();
      const inset = Math.min(
        header.current?.offsetHeight ?? 90,
        innerHeight * 0.4,
      );
      // Track every section inside the band, including leaving ones, so an
      // instant jump never leaves a stale highlight. The hero, FAQ and contact
      // sections resolve to no highlight. querySelectorAll keeps document order.
      const sections = Array.from(
        document.querySelectorAll<HTMLElement>(
          "#top, #athlete, #programmes, #training, .faq-section, .contact-section",
        ),
      );
      const inBand = new Set<Element>();
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries)
            if (entry.isIntersecting) inBand.add(entry.target);
            else inBand.delete(entry.target);
          const current = sections.filter((el) => inBand.has(el)).at(-1);
          const href = current?.id ? `#${current.id}` : null;
          setActive(nav.some((n) => n.href === href) ? href : null);
        },
        { rootMargin: `-${inset}px 0px -35% 0px`, threshold: 0 },
      );
      sections.forEach((el) => observer?.observe(el));
    };
    const resize = new ResizeObserver(observe);
    if (header.current) resize.observe(header.current);
    window.addEventListener("resize", observe);
    observe();
    return () => {
      observer?.disconnect();
      resize.disconnect();
      window.removeEventListener("scroll", updateBackdrop);
      window.removeEventListener("resize", observe);
    };
  }, [notFound]);
  useEffect(() => () => dismissAnimation.current?.cancel(), []);
  const close = (restoreFocus = true) => {
    dismissAnimation.current?.cancel();
    dismissAnimation.current = null;
    dialog.current?.close();
    setMenuOpen(false);
    if (restoreFocus) menuTrigger.current?.focus({ preventScroll: true });
  };
  const dismiss = () => {
    const panel = dialog.current;
    if (!panel?.open || dismissAnimation.current) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      close();
      return;
    }
    const current = getComputedStyle(panel);
    const animation = panel.animate(
      [
        { opacity: current.opacity, transform: current.transform },
        { opacity: 0, transform: "translateX(24px)" },
      ],
      {
        duration: 160,
        easing: "cubic-bezier(0.16, 1, 0.3, 1)",
        fill: "forwards",
      },
    );
    dismissAnimation.current = animation;
    void animation.finished.then(() => close()).catch(() => {});
  };
  return (
    <>
      <header
        className="site-header"
        data-home={!notFound || undefined}
        ref={header}
      >
        <a
          className="wordmark"
          href={notFound ? "/" : "#top"}
          aria-label="Jathleteb home"
        >
          <BrandMark />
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
              {n.label}
            </a>
          ))}
        </nav>
        <div className="header-actions">
          <a href="/learn" className="header-cta">
            <UserCircleIcon size={20} aria-hidden="true" />
            My training
          </a>
          <button
            ref={menuTrigger}
            className="menu-control menu-toggle"
            aria-label="Open navigation menu"
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            onClick={(event) => {
              if (!dialog.current) return;
              dialog.current.dataset.input =
                event.detail === 0 ? "keyboard" : "pointer";
              dialog.current.showModal();
              dialog.current
                ?.querySelector<HTMLButtonElement>(".menu-dismiss")
                ?.focus({ preventScroll: true });
              setMenuOpen(true);
            }}
          >
            <span>Menu</span>
            <span className="menu-control-mark" aria-hidden="true">
              <i />
              <i />
            </span>
          </button>
        </div>
      </header>
      <dialog
        ref={dialog}
        id="mobile-navigation"
        className="menu-dialog"
        aria-label="Navigation"
        onClose={() => setMenuOpen(false)}
        onKeyDown={(e) => {
          if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey) return;
          const controls = Array.from(
            e.currentTarget.querySelectorAll<
              HTMLAnchorElement | HTMLButtonElement
            >("a[href], button:not([disabled])"),
          ).filter((el) => el.getClientRects().length > 0 && el.tabIndex >= 0);
          if (!controls.length) return;
          const current = controls.indexOf(
            document.activeElement as HTMLButtonElement,
          );
          const next =
            current < 0
              ? e.shiftKey
                ? controls.length - 1
                : 0
              : (current + (e.shiftKey ? -1 : 1) + controls.length) %
                controls.length;
          e.preventDefault();
          controls[next].focus();
        }}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <div className="menu-top">
          <span className="wordmark" role="img" aria-label="Jathleteb">
            <BrandMark />
          </span>
          <button
            className="menu-control menu-dismiss"
            onClick={(event) => (event.detail === 0 ? close() : dismiss())}
            aria-label="Close navigation"
          >
            <span>Close</span>
            <span className="menu-control-mark" aria-hidden="true">
              <i />
              <i />
            </span>
          </button>
        </div>
        <p className="menu-eyebrow">Your next rep starts here.</p>
        <nav aria-label="Mobile navigation">
          {nav.map((n, index) => (
            <a
              href={`${base}${n.href}`}
              key={n.href}
              aria-current={active === n.href ? "location" : undefined}
              style={{ "--item": index } as React.CSSProperties}
              onClick={() => {
                setActive(n.href);
                close(false);
              }}
            >
              <span className="menu-item-number" aria-hidden="true">
                0{index + 1}
              </span>
              <span className="menu-item-mask">
                <span className="menu-item-label">{n.label}</span>
              </span>
            </a>
          ))}
        </nav>
        <div className="menu-note" aria-hidden="true">
          <span>
            Built by
            <br />
            <b>the basics.</b>
          </span>
        </div>
        <a
          href="/learn"
          className="button button-primary"
          onClick={() => close(false)}
        >
          My training
        </a>
        <p className="menu-meta">Calisthenics coaching with Josh.</p>
      </dialog>
    </>
  );
}
