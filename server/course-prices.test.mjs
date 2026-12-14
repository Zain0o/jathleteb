import { test } from "node:test";
import assert from "node:assert/strict";
import {
  resolveCoursePriceId,
  validateCoursePriceConfig,
} from "./course-prices.mjs";

const testPrices = {
  programme: "price_TestProgramme",
  routine: "price_TestRoutine",
  customised: "price_TestCustom",
};
const testConfig = (coursePriceIds = testPrices, extra = {}) => ({
  coursePriceIds,
  ...extra,
});
const course = (product, price_id) => ({ product, price_id });

test("test mode uses the environment Price for each sold course product", () => {
  for (const [product, price] of Object.entries(testPrices))
    assert.equal(
      resolveCoursePriceId(course(product, "price_LiveStored"), testConfig()),
      price,
    );
});

test("test mode never falls back to a stored Price for an environment product", () => {
  for (const product of ["programme", "routine", "customised"]) {
    assert.equal(
      resolveCoursePriceId(course(product, "price_LiveStored"), testConfig({})),
      null,
    );
    assert.equal(
      resolveCoursePriceId(
        course(product, "price_LiveStored"),
        testConfig({ [product]: "" }),
      ),
      null,
    );
  }
});

test("test mode keeps the stored Price for original course rows", () => {
  assert.equal(
    resolveCoursePriceId(course("course", "price_Stored"), testConfig()),
    "price_Stored",
  );
  assert.equal(
    resolveCoursePriceId(course("course", null), testConfig()),
    null,
  );
});

test("live mode keeps using the Price stored on the course row", () => {
  for (const stripeKey of ["sk_live_fixture", "rk_live_fixture"]) {
    const config = testConfig(testPrices, { stripeKey });
    for (const product of ["programme", "routine", "customised", "course"])
      assert.equal(
        resolveCoursePriceId(course(product, "price_LiveStored"), config),
        "price_LiveStored",
      );
    assert.equal(resolveCoursePriceId(course("programme", null), config), null);
  }
});

test("course Price configuration is validated at startup", () => {
  validateCoursePriceConfig({});
  validateCoursePriceConfig({
    coursePriceIds: { programme: "", routine: undefined, customised: null },
  });
  validateCoursePriceConfig({
    coursePriceIds: { programme: "price_Test1", routine: "price_Test2" },
  });
  for (const value of ["invalid", "price_", " price_Test", "price_Test!"])
    assert.throws(
      () => validateCoursePriceConfig({ coursePriceIds: { programme: value } }),
      /Invalid server-side course Price configuration/,
    );
  assert.throws(
    () =>
      validateCoursePriceConfig({ coursePriceIds: { coaching: "price_X" } }),
    /Unknown server-side course Price product/,
  );
});
