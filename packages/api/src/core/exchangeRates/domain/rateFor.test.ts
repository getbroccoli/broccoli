import { describe, expect, it } from "vitest";

import { rateFor } from "./rateFor";

const DAY = "2026-12-08";

describe("rateFor", () => {
  it("uses 1 for pounds against pounds with no rows", () => {
    expect(rateFor([], { from: "GBP", to: "GBP", on: DAY })).toEqual({
      rate: "1.0000000000",
      rateDate: DAY,
    });
  });

  it("uses 1 for euros against euros with no rows", () => {
    expect(rateFor([], { from: "EUR", to: "EUR", on: DAY })).toEqual({
      rate: "1.0000000000",
      rateDate: DAY,
    });
  });

  it("has no rate for a currency outside the ISO table", () => {
    expect(rateFor([], { from: "XXX", to: "GBP", on: DAY })).toBeNull();
  });

  it("has no rate for euros against pounds with no rows", () => {
    expect(rateFor([], { from: "EUR", to: "GBP", on: DAY })).toBeNull();
  });

  it("uses Friday's rate on Sunday", () => {
    const rows = [{ currency: "GBP", date: "2026-12-11", perEur: "0.8624000000" }];

    expect(rateFor(rows, { from: "EUR", to: "GBP", on: "2026-12-13" })).toEqual({
      rate: "0.8624000000",
      rateDate: "2026-12-11",
    });
  });

  it("does not fall back to an older row when a later row is after the day", () => {
    const rows = [
      { currency: "GBP", date: "2026-12-01", perEur: "0.8500000000" },
      { currency: "GBP", date: "2026-12-10", perEur: "0.8624000000" },
    ];

    expect(rateFor(rows, { from: "EUR", to: "GBP", on: "2026-12-09" })).toBeNull();
  });

  it("uses the newest row when the day is after it, even more than 7 days back", () => {
    const rows = [{ currency: "GBP", date: "2026-12-01", perEur: "0.8500000000" }];

    expect(rateFor(rows, { from: "EUR", to: "GBP", on: "2026-12-09" })).toEqual({
      rate: "0.8500000000",
      rateDate: "2026-12-01",
    });
  });

  it("has no rate when the only row is after the day", () => {
    const rows = [{ currency: "GBP", date: "2026-12-10", perEur: "0.8624000000" }];

    expect(rateFor(rows, { from: "EUR", to: "GBP", on: "2026-12-09" })).toBeNull();
  });

  it("crosses two currencies on the same date", () => {
    const rows = [
      { currency: "USD", date: DAY, perEur: "1.0523000000" },
      { currency: "CHF", date: DAY, perEur: "0.8421000000" },
    ];

    expect(rateFor(rows, { from: "USD", to: "CHF", on: DAY })).toEqual({
      rate: "0.8002470778",
      rateDate: DAY,
    });
  });

  it("has no rate when the needed currencies are on different dates", () => {
    const rows = [
      { currency: "USD", date: "2026-12-08", perEur: "1.0523000000" },
      { currency: "CHF", date: "2026-12-09", perEur: "0.8421000000" },
    ];

    expect(rateFor(rows, { from: "USD", to: "CHF", on: "2026-12-09" })).toBeNull();
  });

  it("reads pounds per euro from the euro into pounds", () => {
    const rows = [{ currency: "GBP", date: DAY, perEur: "0.8624000000" }];

    expect(rateFor(rows, { from: "EUR", to: "GBP", on: DAY })).toEqual({
      rate: "0.8624000000",
      rateDate: DAY,
    });
  });

  it("inverts pounds per euro for pounds into euros", () => {
    const rows = [{ currency: "GBP", date: DAY, perEur: "0.8624000000" }];

    expect(rateFor(rows, { from: "GBP", to: "EUR", on: DAY })).toEqual({
      rate: "1.1595547310",
      rateDate: DAY,
    });
  });
});
