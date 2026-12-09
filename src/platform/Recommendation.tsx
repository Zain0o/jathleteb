// Josh's recommendation rule (4 December 2026): present the programme as a
// good, complete plan, then always add that online coaching goes further.
export function Recommendation({ product = "12-week programme" }) {
  return (
    <aside
      className="academy-notice recommendation"
      aria-label="Josh’s recommendation"
    >
      <p>
        <strong>The {product} is a complete plan.</strong> If you want to get
        started or follow a clear plan, it’s all you need.
      </p>
      <p>
        For quicker, more personalised progress, online coaching is the best
        option: Josh builds and updates your plan around you, with weekly
        check-ins. It goes further; it doesn’t replace the programme.
      </p>
    </aside>
  );
}
