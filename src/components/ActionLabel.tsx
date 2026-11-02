import type { ReactNode } from "react";
import "./action-label.css";

export function ActionLabel({
  label,
  detail,
  icon,
}: {
  label: string;
  detail?: string;
  icon?: ReactNode;
}) {
  return (
    <>
      {icon && (
        <span className="action-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="action-copy">
        <span className="action-title">{label}</span>
        {detail && <span className="action-detail">{detail}</span>}
      </span>
    </>
  );
}
