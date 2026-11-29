import "../brand-loader.css";
export function BrandLoader({
  label = "Loading JATHLETEB…",
}: {
  label?: string;
}) {
  return (
    <div className="brand-loader" role="status" aria-label={label}>
      <span className="brand-loader-mark" aria-hidden="true" />
      <span className="brand-loader-label">{label}</span>
    </div>
  );
}
