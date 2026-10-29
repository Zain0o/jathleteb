import "../brand.css";

/** Original vector symbol extracted from the client-supplied PDF. */
export function BrandMark() {
  return (
    <>
      <img
        className="brand-symbol"
        src="/brand/jathleteb-symbol.svg"
        width="116"
        height="101"
        alt=""
        aria-hidden="true"
      />
      <span className="brand-wordmark" aria-hidden="true">
        JATHLETEB<span className="brand-period">.</span>
      </span>
    </>
  );
}
