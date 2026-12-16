// Checks the prerendered home page against the checkoutAvailable flag in
// src/data.ts (jathleteb #152). While checkout is not connected, the PDF
// plans, the customised plan and online coaching must say "Coming soon", keep
// their prices, and never promise "secure checkout" or show a "Buy" button.
// Run after `vite build && node scripts/prerender.mjs`; `npm run build` runs it.
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  checkoutAvailable,
  coursePrice,
  customisedPlan,
  offerCopyFor,
  onlineCoaching,
  pdfPrice,
} from "../src/data.ts";

// Turning the flag on restores the wording the page used before #152.
const on = offerCopyFor(true);
assert.equal(on.customisedButton, "Buy a customised plan");
assert.equal(on.customisedDetail, "£50 · secure checkout");
assert.equal(on.pdfButton, "Buy the PDF");
assert.equal(on.pdfDetail("Beginner"), "Beginner plans · secure checkout");
assert.equal(on.coachingButton, "Choose a coaching plan");
assert.equal(on.coachingDetail, "£200 or £500 · secure checkout");
assert.equal(
  on.coachingFaq,
  "Choose your plan and pay through secure checkout on the learning platform.",
);
assert.equal(
  on.buyFaq,
  "PDF plans, the £50 customised plan and online coaching are bought through secure checkout on the JATHLETEB learning platform.",
);
assert.equal(
  `${on.priceNote.before} learning platform${on.priceNote.after}`,
  "PDF plans, the customised plan and online coaching are bought on the learning platform.",
);

// With the flag off, no piece of the copy promises checkout or says "Buy".
const off = offerCopyFor(false);
const offText = JSON.stringify({
  ...off,
  pdfDetail: off.pdfDetail("Beginner"),
});
assert.doesNotMatch(offText, /secure checkout/i);
assert.doesNotMatch(offText, /\bbuy\b/i);
for (const detail of [
  off.customisedDetail,
  off.pdfDetail("Beginner"),
  off.coachingDetail,
])
  assert.match(detail, / · Coming soon$/);
assert.match(off.coachingFaq, /coming soon/i);
assert.match(off.buyFaq, /coming soon/i);
assert.match(off.priceNote.before, /coming soon/i);

// Prices stay as published.
assert.equal(pdfPrice, 25);
assert.equal(customisedPlan.price, 50);
assert.equal(onlineCoaching.fourWeekPrice, 200);
assert.equal(onlineCoaching.twelveWeekPrice, 500);
assert.equal(coursePrice, 250);

// The built home page uses the copy for the current flag value.
const html = fs.readFileSync("dist/index.html", "utf8");
const text = (fragment) =>
  fragment
    .replace(/<!--.*?-->/gs, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
const page = text(html);
const copy = offerCopyFor(checkoutAvailable);
const offers = [
  ["customised-detail", copy.customisedButton, copy.customisedDetail],
  ["pdf-detail", copy.pdfButton, copy.pdfDetail("Beginner")],
  ["coaching-detail", copy.coachingButton, copy.coachingDetail],
];
for (const [id, button, detail] of offers) {
  const link = html.match(
    new RegExp(`<a [^>]*aria-describedby="${id}"[^>]*>(.*?)</a>`, "s"),
  );
  assert.ok(link, `No offer link described by #${id}`);
  assert.equal(text(link[1]), button, `Offer link for #${id}`);
  const line = html.match(new RegExp(`<p id="${id}"[^>]*>(.*?)</p>`, "s"));
  assert.ok(line, `No #${id} line`);
  assert.equal(text(line[1]), detail, `#${id} line`);
}
for (const answer of [
  copy.coachingFaq,
  copy.buyFaq,
  `${copy.priceNote.before} learning platform${copy.priceNote.after}`,
])
  assert.ok(page.includes(answer), `Home page is missing: ${answer}`);
assert.ok(
  page.includes(
    `final course content is prepared. ${copy.priceNote.before} learning platform${copy.priceNote.after}`,
  ),
  "The price note is missing or not separated from the course sentence.",
);
for (const price of ["£25", "£50", "£200", "£500", "£250"])
  assert.ok(page.includes(price), `Home page is missing the price ${price}`);
if (!checkoutAvailable) {
  assert.doesNotMatch(html, /secure checkout/i);
  for (const label of [
    "Buy the PDF",
    "Buy a customised plan",
    "Choose a coaching plan",
  ])
    assert.ok(!page.includes(label), `Home page still shows "${label}"`);
  assert.doesNotMatch(page, /\bBuy\b/, "Home page still shows a Buy button");
  const comingSoon = page.match(/Coming soon/g)?.length ?? 0;
  assert.ok(
    comingSoon >= 3,
    `Expected 3 "Coming soon" offers, found ${comingSoon}`,
  );
}
console.log(
  `PASS checkout copy: checkoutAvailable=${checkoutAvailable}; the built home page shows ${
    checkoutAvailable ? "secure checkout" : '"Coming soon"'
  } for the PDF plans, customised plan and online coaching, the FAQ and price note match, and prices £25, £50, £200, £500 and £250 are shown.`,
);
