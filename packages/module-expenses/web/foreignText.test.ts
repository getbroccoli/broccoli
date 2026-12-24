import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  currencyOptionLabel,
  differencePercentText,
  differsWarning,
  ecbRateSentence,
  inCompanyCurrencyLabel,
  noRateSentence,
  shownRate,
} from "./foreignText";

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-24T12:00:00Z") });
});

afterEach(() => {
  vi.useRealTimers();
});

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

it("says an ECB rate came from the ECB on its date", () => {
  expect(ecbRateSentence("€180.00", "0.8624000000", "2026-12-08")).toBe(
    "€180.00 at 0.8624, the ECB rate for Tue 8 Dec. Change it if your card charged a different rate.",
  );
});

it("shows the percentage a card rate differs from the reference by", () => {
  expect(differencePercentText("0.8930000000", "0.8624000000")).toBe("3.5");
});

it("shows a whole percentage without a decimal", () => {
  expect(differencePercentText("1.0200000000", "1.0000000000")).toBe("2");
});

it("warns that a card rate differs beyond the allowed percentage", () => {
  expect(differsWarning("0.8930000000", "0.8624000000", 2)).toBe(
    "Your rate 0.8930 differs from the ECB rate by 3.5%. The allowed difference is 2%. Add the card statement as a second file.",
  );
});

it("warns with a whole allowed percentage", () => {
  expect(differsWarning("1.0200000000", "1.0000000000", 5)).toBe(
    "Your rate 1.0200 differs from the ECB rate by 2%. The allowed difference is 5%. Add the card statement as a second file.",
  );
});

it("says there is no ECB rate for the date and offers the alternatives", () => {
  expect(noRateSentence()).toBe(
    "No European Central Bank rate for this date. Type the rate, or the amount your card charged.",
  );
});

it("labels pounds as the company currency", () => {
  expect(inCompanyCurrencyLabel("GBP")).toBe("In pounds");
});

it("labels another company currency by its code", () => {
  expect(inCompanyCurrencyLabel("EUR")).toBe("In EUR");
});
