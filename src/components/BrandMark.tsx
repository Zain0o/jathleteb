import "../brand.css";

/** Original vector symbol extracted from the client-supplied PDF. */
export function BrandMark({
  symbol = true,
  wordmark = true,
}: {
  symbol?: boolean;
  wordmark?: boolean;
}) {
  return (
    <>
      {symbol && (
        <img
          className="brand-symbol"
          src="/brand/jathleteb-symbol.svg"
          width="116"
          height="101"
          alt=""
          aria-hidden="true"
        />
      )}
      {wordmark && (
        <span className="brand-wordmark" aria-hidden="true">
          JATHLETEB<span className="brand-period">.</span>
        </span>
      )}
    </>
  );
}
