import { useId, useRef, useState } from "react";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import "./delete-account.css";

export function DeleteAccount({
  demo,
  busy,
  onDelete,
}: {
  demo: boolean;
  busy: boolean;
  onDelete: (password: string) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    keep = useRef<HTMLButtonElement>(null);
  const [password, setPassword] = useState(""),
    [confirmation, setConfirmation] = useState(""),
    [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const id = useId();
  const clear = () => {
    setPassword("");
    setConfirmation("");
    setError("");
  };
  const close = () => {
    if (pending) return;
    dialog.current?.close();
    clear();
    trigger.current?.focus({ preventScroll: true });
  };
  return (
    <section className="account-deletion" aria-labelledby={id + "-section"}>
      <h2 id={id + "-section"}>DELETE ACCOUNT</h2>
      <p>
        Permanently remove your account, personal training data and course
        access.
      </p>
      {demo ? (
        <p className="academy-help">
          This sample profile has no real account to delete.
        </p>
      ) : (
        <button
          ref={trigger}
          type="button"
          className="account-delete-button"
          disabled={busy}
          aria-haspopup="dialog"
          onClick={() => {
            clear();
            dialog.current?.showModal();
            keep.current?.focus({ preventScroll: true });
          }}
        >
          Delete my account
        </button>
      )}
      <dialog
        ref={dialog}
        className="workspace-dialog delete-account-dialog"
        aria-labelledby={id + "-title"}
        aria-describedby={id + "-description"}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
      >
        <div className="workspace-dialog-header">
          <h2 id={id + "-title"}>DELETE YOUR ACCOUNT?</h2>
          <button
            type="button"
            className="workspace-icon-button"
            aria-label="Close account deletion"
            disabled={pending}
            onClick={close}
          >
            <XIcon size={20} />
          </button>
        </div>
        <form
          className="delete-account-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (pending || confirmation !== "DELETE" || !password) return;
            setPending(true);
            setError("");
            try {
              await onDelete(password);
            } catch (cause) {
              setError((cause as Error).message);
              setPassword("");
            } finally {
              setPending(false);
            }
          }}
        >
          <div className="delete-account-body">
            <p id={id + "-description"}>
              This cannot be undone. Your profile, course access, lesson
              progress, workouts, skill records and coaching check-ins will be
              deleted. You will be signed out on every device.
            </p>
            <p>
              Active coaching subscriptions will be cancelled and open checkouts
              closed. Deleting your account does not automatically refund
              purchases.
            </p>
            <p>
              Limited payment records are retained for accounting or disputes,
              without your deleted profile. Payment-provider and WhatsApp
              records are managed separately.{" "}
              <a href="/privacy">Privacy notice</a>
            </p>
            <label>
              Current password
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                value={password}
                maxLength={128}
                required
                disabled={pending}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <label>
              Type DELETE to confirm
              <input
                name="confirmation"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={confirmation}
                required
                pattern="DELETE"
                maxLength={6}
                disabled={pending}
                onChange={(event) => setConfirmation(event.target.value)}
              />
            </label>
            {error && (
              <p className="academy-error" role="alert">
                {error}
              </p>
            )}
          </div>
          <div className="delete-account-actions">
            <button
              ref={keep}
              type="button"
              className="academy-secondary"
              autoFocus
              disabled={pending}
              onClick={close}
            >
              Keep my account
            </button>
            <button
              type="submit"
              className="account-delete-button"
              disabled={
                pending || busy || confirmation !== "DELETE" || !password
              }
              aria-busy={pending}
            >
              {pending ? "Deleting account…" : "Permanently delete account"}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
