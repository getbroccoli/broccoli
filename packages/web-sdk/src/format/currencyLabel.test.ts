import { expect, it } from "vitest";

import { currencyLabelOf } from "./currencyLabel";

it.each([
  ["USD", "USD · US dollar"],
  ["GBP", "GBP · British pound"],
  ["HKD", "HKD · Hong Kong dollar"],
  ["AED", "AED · United Arab Emirates dirham"],
  ["EUR", "EUR · Euro"],
])("labels %s keeping proper nouns", (code, label) => {
  expect(currencyLabelOf(code)).toBe(label);
});
