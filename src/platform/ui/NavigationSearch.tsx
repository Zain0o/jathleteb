import { useEffect, useId, useRef, useState } from "react";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { ArrowUpRightIcon } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { workspacePages } from "./navigation";

export function NavigationSearch({ prefix }: { prefix: string }) {
  const dialog = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(""),
    [active, setActive] = useState(0),
    [open, setOpen] = useState(false);
  const id = useId();
  const results = workspacePages.filter((page) =>
    [page.label, page.short, page.path, page.hint]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const show = () => {
    if (dialog.current?.open) return;
    setQuery("");
    setActive(0);
    dialog.current?.showModal();
    setOpen(true);
    input.current?.focus();
  };
  const close = (restore = true) => {
    dialog.current?.close();
    setOpen(false);
    if (restore) trigger.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== "k" ||
        !(event.metaKey || event.ctrlKey) ||
        event.altKey
      )
        return;
      if (
        (event.target as HTMLElement).closest(
          'input,textarea,[contenteditable="true"]',
        ) &&
        !dialog.current?.open
      )
        return;
      if (document.querySelector("dialog[open]") && !dialog.current?.open)
        return;
      event.preventDefault();
      if (dialog.current?.open) {
        dialog.current.close();
        setOpen(false);
        trigger.current?.focus();
      } else {
        setQuery("");
        setActive(0);
        dialog.current?.showModal();
        setOpen(true);
        input.current?.focus();
      }
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    if (open)
      document
        .getElementById(id + "-option-" + active)
        ?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [active, id, open]);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="workspace-search-trigger"
        aria-label="Search workspace ⌘ K"
        aria-keyshortcuts="Meta+k Control+k"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        onClick={show}
      >
        <MagnifyingGlassIcon size={18} aria-hidden="true" />
        <span>Search workspace</span>
        <kbd>⌘ K</kbd>
      </button>
      <dialog
        ref={dialog}
        id={id}
        className="workspace-dialog workspace-search"
        aria-labelledby={id + "-title"}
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
            <p className="workspace-eyebrow">YOUR WORKSPACE</p>
            <h2 id={id + "-title"}>WHERE TO NEXT?</h2>
          </div>
          <button
            type="button"
            className="workspace-icon-button"
            aria-label="Close workspace search"
            onClick={() => close()}
          >
            <XIcon size={21} />
          </button>
        </div>
        <label htmlFor={id + "-input"} className="sr-only">
          Search workspace pages
        </label>
        <div className="workspace-search-field">
          <MagnifyingGlassIcon size={21} aria-hidden="true" />
          <input
            ref={input}
            id={id + "-input"}
            type="search"
            role="combobox"
            aria-expanded={open}
            aria-autocomplete="list"
            aria-controls={id + "-list"}
            aria-activedescendant={
              results[active] ? id + "-option-" + active : undefined
            }
            placeholder="Courses, workouts, check-ins…"
            autoComplete="off"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (
                ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) &&
                results.length
              ) {
                event.preventDefault();
                setActive((index) =>
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? results.length - 1
                      : (index +
                          (event.key === "ArrowDown" ? 1 : -1) +
                          results.length) %
                        results.length,
                );
              }
              if (event.key === "Enter" && results[active]) {
                event.preventDefault();
                document.getElementById(id + "-option-" + active)?.click();
              }
            }}
          />
        </div>
        <div
          id={id + "-list"}
          role="listbox"
          aria-label="Workspace pages"
          className="workspace-search-results"
        >
          {results.map((page, index) => {
            const Icon = page.icon;
            return (
              <a
                key={page.path}
                id={id + "-option-" + index}
                role="option"
                aria-selected={active === index}
                tabIndex={-1}
                href={prefix + page.path}
                onPointerMove={() => setActive(index)}
                onClick={() => close(false)}
              >
                <Icon size={22} aria-hidden="true" />
                <span>
                  <strong>{page.label}</strong>
                  <small>{page.hint}</small>
                </span>
                <ArrowUpRightIcon size={17} aria-hidden="true" />
              </a>
            );
          })}
        </div>
        {!results.length && (
          <p className="workspace-search-empty" role="status">
            No pages match “{query}”. Try courses, workouts or account.
          </p>
        )}
        <div className="workspace-search-footer">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> to move · <kbd>Enter</kbd> to open
          </span>
          <span>
            <kbd>Esc</kbd> to close
          </span>
        </div>
      </dialog>
    </>
  );
}
