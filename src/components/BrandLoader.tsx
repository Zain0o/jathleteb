import { BrandMark } from "./BrandMark";
import "../brand-loader.css";
export function BrandLoader({
  label = "Loading JATHLETEB…",
}: {
  label?: string;
}) {
  return (
    <div className="brand-loader" role="status" aria-label={label}>
      <span className="brand-loader-symbol" aria-hidden="true">
        <BrandMark wordmark={false} />
      </span>
      <span className="brand-loader-label">{label}</span>
    </div>
  );
}
