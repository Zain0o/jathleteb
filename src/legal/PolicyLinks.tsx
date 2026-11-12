import "./policies.css";
export function PolicyLinks({
  label = "Legal information",
}: {
  label?: string;
}) {
  return (
    <nav className="policy-links" aria-label={label}>
      <a href="/terms">Terms of use</a>
      <a href="/privacy">Privacy notice</a>
      <a href="/copyright">Copyright & content licence</a>
    </nav>
  );
}
