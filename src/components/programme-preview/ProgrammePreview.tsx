import { clickedBackdrop } from "../dialogBackdrop";
import { useEffect, useRef } from "react";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { programmes, type Level } from "../../data";
import ProgrammeScene from "./ProgrammeScene";
import "./preview.css";
export default function ProgrammePreview({
  level,
  onClose,
}: {
  level: Level;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const panel = dialog.current;
    panel?.showModal();
    return () => panel?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="programme-preview-dialog"
      aria-labelledby="preview-title"
      aria-describedby="preview-description"
      onClose={() => {
        // Strict Mode can reopen after effect cleanup before its close event fires.
        if (!dialog.current?.open) onClose();
      }}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey) return;
        const controls = Array.from(
          e.currentTarget.querySelectorAll<HTMLElement>(
            "button:not([disabled]), a[href]",
          ),
        );
        const first = controls[0],
          last = controls.at(-1);
        const target =
          e.shiftKey && document.activeElement === first
            ? last
            : !e.shiftKey && document.activeElement === last
              ? first
              : null;
        if (target) {
          e.preventDefault();
          target.focus();
        }
      }}
      onClick={(e) => {
        if (clickedBackdrop(e)) onClose();
      }}
    >
      <div className="programme-preview-heading">
        <div>
          <p className="preview-eyebrow">Inside your training</p>
          <h2 id="preview-title">{programmes[level].name} programme</h2>
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label="Close programme preview"
          onClick={onClose}
          autoFocus
        >
          <XIcon size={24} aria-hidden="true" />
        </button>
      </div>
      <p id="preview-description" className="programme-preview-description">
        Follow your lessons. See your progress. Keep your training in one place.
      </p>
      <ProgrammeScene level={level} />
      <div className="programme-preview-footer">
        <p>
          Sample workspace illustration. Progress shown is an example. Final
          videos and resources are being prepared.
        </p>
        <a className="button button-primary" href="/learn/demo/courses">
          Explore sample programmes
        </a>
      </div>
    </dialog>
  );
}
