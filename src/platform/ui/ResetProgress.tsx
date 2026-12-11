import { useEffect, useId, useRef, useState } from "react";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import "./reset-progress.css";
export function ResetProgress({
  all = false,
  busy,
  onReset,
}: {
  all?: boolean;
  busy: boolean;
  onReset: () => Promise<boolean>;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    mounted = useRef(true);
  const [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const id = useId();
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const close = () => {
    if (pending) return;
    dialog.current?.close();
    trigger.current?.focus({ preventScroll: true });
    setError("");
  };
  return (
    <div className="reset-progress-control">
      <button
        ref={trigger}
        type="button"
        className="academy-secondary"
        disabled={busy || pending}
        aria-haspopup="dialog"
        onClick={() => {
          document
            .querySelectorAll<HTMLVideoElement>(".protected-video-frame video")
            .forEach((v) => v.pause());
          setError("");
          dialog.current?.showModal();
        }}
      >
        <ArrowCounterClockwiseIcon size={18} aria-hidden="true" />
        {all ? "Reset all course progress" : "Reset programme"}
      </button>
      <dialog
        ref={dialog}
        className="workspace-dialog reset-progress-dialog"
        aria-labelledby={id + "-title"}
        aria-describedby={id + "-description"}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <div className="workspace-dialog-header">
          <h2 id={id + "-title"}>
            {all ? "RESET ALL COURSE PROGRESS?" : "RESET THIS PROGRAMME?"}
          </h2>
          <button
            type="button"
            className="workspace-icon-button"
            aria-label="Close reset confirmation"
            disabled={pending}
            onClick={close}
          >
            <XIcon size={20} />
          </button>
        </div>
        <div className="reset-progress-body">
          <p id={id + "-description"}>
            {all
              ? "Every lesson in all your programmes"
              : "Every lesson in this programme"}{" "}
            will be marked incomplete. This cannot be undone.
          </p>
          <p>
            Your purchases, course access, workouts, skill records and coaching
            messages stay as they are.
          </p>
          {error && (
            <p className="academy-error" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="reset-progress-actions">
          <button
            type="button"
            className="academy-secondary"
            disabled={pending}
            onClick={close}
          >
            Keep my progress
          </button>
          <button
            type="button"
            className="academy-button"
            disabled={pending || busy}
            onClick={async () => {
              setPending(true);
              setError("");
              try {
                const success = await onReset();
                if (!mounted.current) return;
                setPending(false);
                if (success) {
                  dialog.current?.close();
                  trigger.current?.focus({ preventScroll: true });
                } else
                  setError("Progress could not be reset. Please try again.");
              } catch {
                if (mounted.current) {
                  setPending(false);
                  setError("Progress could not be reset. Please try again.");
                }
              }
            }}
          >
            {pending ? "Resetting…" : "Reset progress"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
