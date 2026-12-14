import { liveMode } from "./coaching.mjs";

// Course products sold through one-off Stripe Checkout. Test mode resolves
// their Price from the server environment so a test key never reaches a live
// Price stored in the database. Original `course` rows keep using the row.
export const envCourseProducts = ["programme", "routine", "customised"];

const pricePattern = /^price_[A-Za-z0-9]+$/;
const isSet = (value) => value !== undefined && value !== null && value !== "";

export function validateCoursePriceConfig(config) {
  for (const [product, id] of Object.entries(config.coursePriceIds ?? {})) {
    if (!envCourseProducts.includes(product))
      throw new Error("Unknown server-side course Price product.");
    if (isSet(id) && (typeof id !== "string" || !pricePattern.test(id)))
      throw new Error("Invalid server-side course Price configuration.");
  }
}

export function resolveCoursePriceId(course, config) {
  const databasePrice = course?.price_id ?? null;
  // Live checkout keeps the Price configured on the course row.
  if (liveMode(config)) return databasePrice;
  const product = course?.product ?? "course";
  if (!envCourseProducts.includes(product)) return databasePrice;
  // Test mode never falls back to the database Price for these products: a
  // stored live Price must not be charged, or exposed, while testing.
  const envPrice = config.coursePriceIds?.[product];
  return isSet(envPrice) ? envPrice : null;
}
