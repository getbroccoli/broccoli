import { expect, it } from "vitest";

import { currencyOptionLabel, differencePercentText, shownRate } from "./foreignText";

it("labels a currency option with its code and name", () => {
  expect(currencyOptionLabel("EUR")).toBe("EUR · Euro");
});

it("shows an ECB rate to four decimal places", () => {
  expect(shownRate("0.8624000000")).toBe("0.8624");
});

it("keeps a trailing zero when showing a card rate", () => {
  expect(shownRate("0.8930000000")).toBe("0.8930");
});

it("shows a rate with more than four decimals in full", () => {
  expect(shownRate("1.1595547310")).toBe("1.1595547310");
});

it("shows the percentage a card rate differs from the reference by", () => {
  expect(differencePercentText("0.8930000000", "0.8624000000")).toBe("3.5");
});

it("shows a whole percentage without a decimal", () => {
  expect(differencePercentText("1.0200000000", "1.0000000000")).toBe("2");
});
