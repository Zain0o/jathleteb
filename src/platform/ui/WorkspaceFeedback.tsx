import { useEffect, useRef, useState } from "react";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
export function StatusToast({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss: () => void;
}) {
  const [paused, setPaused] = useState(false),
    [hidden, setHidden] = useState(false);
  const previousFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (
      message &&
      document.activeElement instanceof HTMLElement &&
      !document.activeElement.closest(".workspace-toast")
    )
      previousFocus.current = document.activeElement;
  }, [message]);
  useEffect(() => {
    const visibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, []);
  useEffect(() => {
    if (!message || paused || hidden) return;
    const timer = setTimeout(onDismiss, 6500);
    return () => clearTimeout(timer);
  }, [message, paused, hidden, onDismiss]);
  return (
    <div
      className="workspace-notifications"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {message && (
        <div
          className="workspace-toast"
          key={message}
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocusCapture={() => setPaused(true)}
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget))
              setPaused(false);
          }}
        >
          <CheckCircleIcon size={23} weight="fill" aria-hidden="true" />
          <p>{message}</p>
          <button
            type="button"
            className="workspace-icon-button"
            aria-label="Dismiss notification"
            onClick={() => {
              setPaused(false);
              const target = previousFocus.current?.isConnected
                ? previousFocus.current
                : document.querySelector<HTMLElement>("#academy-main");
              target?.focus({ preventScroll: true });
              onDismiss();
            }}
          >
            <XIcon size={19} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
export function WorkspaceSkeleton() {
  return (
    <section
      className="workspace-skeleton"
      role="status"
      aria-label="Loading your workspace"
    >
      <span className="sr-only">Opening your workspace…</span>
      <div className="workspace-skeleton-heading" aria-hidden="true" />
      <div className="workspace-skeleton-line" aria-hidden="true" />
      <div className="workspace-skeleton-grid" aria-hidden="true">
        <div />
        <div />
      </div>
    </section>
  );
}
