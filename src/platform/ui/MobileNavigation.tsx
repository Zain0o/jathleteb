import { useEffect, useRef, useState } from "react";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { workspacePages } from "./navigation";

const interactive =
  "input, select, textarea, button, a[href], summary, [contenteditable]";

export function MobileNavigation({
  prefix,
  path,
  coach,
}: {
  prefix: string;
  path: string;
  coach: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLElement>(null);
  // WebKit ignores scroll-padding when it scrolls a focused field into view,
  // so a tall field (such as lesson text) can stop partly behind this fixed
  // bar. After the browser's own focus scroll, nudge the page by the overlap.
  useEffect(() => {
    const gap = 16;
    const onFocus = (event: FocusEvent) => {
      const nav = bar.current;
      const target = event.target;
      if (!nav || !(target instanceof HTMLElement) || nav.contains(target))
        return;
      if (target.closest("dialog")) return;
      // Only controls the browser itself scrolls into view. Programmatic focus
      // of containers such as #academy-main (tabIndex -1, focused with
      // preventScroll on every route change) must never move the page.
      if (target.tabIndex < 0 || !target.matches(interactive)) return;
      requestAnimationFrame(() => {
        const rect = nav.getBoundingClientRect();
        // display: none (wider screens) reports an empty box at the top.
        if (!rect.height || rect.top >= innerHeight) return;
        const navTop = rect.top;
        const box = target.getBoundingClientRect();
        const overlap = box.bottom + gap - navTop;
        if (overlap <= 0) return;
        // Never push the field's top out of view to show its bottom.
        const room = Math.max(0, box.top - gap);
        window.scrollBy({ top: Math.min(overlap, room), behavior: "instant" });
      });
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, []);
  const close = (restore = true) => {
    dialog.current?.close();
    setOpen(false);
    if (restore) trigger.current?.focus({ preventScroll: true });
  };
  const moreActive = ["/checkins", "/account", "/admin"].some((suffix) =>
    path.endsWith(suffix),
  );
  return (
    <>
      <nav
        ref={bar}
        className="workspace-mobile-nav"
        aria-label="Learning navigation"
      >
        {workspacePages.slice(0, 4).map((page) => {
          const Icon = page.icon;
          const current =
            page.path === "/courses"
              ? path === prefix + "/courses" ||
                path.startsWith(prefix + "/course/")
              : path === prefix + page.path;
          return (
            <a
              key={page.path}
              href={prefix + page.path}
              aria-label={page.path === "" ? "Home dashboard" : page.label}
              aria-current={current ? "page" : undefined}
            >
              <Icon size={21} aria-hidden="true" />
              <span>{page.short}</span>
            </a>
          );
        })}
        <button
          ref={trigger}
          type="button"
          aria-label="More workspace pages"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls="workspace-more"
          data-current={moreActive}
          onClick={() => {
            dialog.current?.showModal();
            setOpen(true);
          }}
        >
          <DotsThreeIcon size={21} aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>
      <dialog
        ref={dialog}
        id="workspace-more"
        className="workspace-dialog workspace-more"
        aria-labelledby="workspace-more-title"
        onClose={() => setOpen(false)}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClick={(event) => {
          if (event.target === dialog.current) close();
        }}
      >
        <div className="workspace-dialog-header">
          <div>
            <p className="workspace-eyebrow">JATHLETEB</p>
            <h2 id="workspace-more-title">YOUR WORKSPACE.</h2>
          </div>
          <button
            type="button"
            className="workspace-icon-button"
            aria-label="Close more pages"
            onClick={() => close()}
          >
            <XIcon size={21} />
          </button>
        </div>
        <nav aria-label="More learning pages" className="workspace-more-links">
          {workspacePages.slice(4).map((page) => {
            const Icon = page.icon;
            return (
              <a
                key={page.path}
                href={prefix + page.path}
                aria-current={path === prefix + page.path ? "page" : undefined}
                onClick={() => close(false)}
              >
                <Icon size={23} aria-hidden="true" />
                <span>
                  {page.label}
                  <small>{page.hint}</small>
                </span>
              </a>
            );
          })}
          {coach && (
            <a href="/learn/admin" onClick={() => close(false)}>
              Coach studio
            </a>
          )}
          <a href="/" onClick={() => close(false)}>
            Back to the website
          </a>
        </nav>
      </dialog>
    </>
  );
}
