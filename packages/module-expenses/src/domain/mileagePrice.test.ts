import { describe, expect, it } from "vitest";

import {
  countedTenths,
  isPayable,
  type MileageQuote,
  quoteMileage,
  ratesInForce,
} from "./mileagePrice";

const CAR_45_25 = {
  hmrcFirstPence: 45,
  hmrcAbovePence: 25,
  companyFirstPence: 45,
  companyAbovePence: 25,
};

const CAR_55_25 = {
  hmrcFirstPence: 55,
  hmrcAbovePence: 25,
  companyFirstPence: 55,
  companyAbovePence: 25,
};

const CAR_45_45_AGAINST_HMRC_45_25 = {
  hmrcFirstPence: 45,
  hmrcAbovePence: 25,
  companyFirstPence: 45,
  companyAbovePence: 45,
};

const MOTORCYCLE_24_24 = {
  hmrcFirstPence: 24,
  hmrcAbovePence: 24,
  companyFirstPence: 24,
  companyAbovePence: 24,
};

const PASSENGERS_5_5 = { hmrc: 5, company: 5 };

describe("quoteMileage", () => {
  it("splits a car journey around the 10,000-mile limit at matching rates", () => {
    const quote = quoteMileage({
      vehicle: "car_or_van",
      milesTenths: 1510,
      passengers: 0,
      countedTenths: 98800,
      currency: "GBP",
      rates: CAR_45_25,
      passengerPence: PASSENGERS_5_5,
    });

    expect(quote).toEqual({
      lines: [
        {
          band: "first",
          milesTenths: 1200,
          ratePence: 45,
          amountMinor: 5400n,
          taxableMinor: 0n,
        },
        {
          band: "above",
          milesTenths: 310,
          ratePence: 25,
          amountMinor: 775n,
          taxableMinor: 0n,
        },
      ],
      totalMinor: 6175n,
      taxableMinor: 0n,
      milesBeforeTenths: 98800,
      milesAfterTenths: 100310,
    });
  });

  it("prices the same split at 55 and 25 pence", () => {
    const quote = quoteMileage({
      vehicle: "car_or_van",
      milesTenths: 1510,
      passengers: 0,
      countedTenths: 98800,
      currency: "GBP",
      rates: CAR_55_25,
      passengerPence: PASSENGERS_5_5,
    });

    expect(quote).toEqual({
      lines: [
        {
          band: "first",
          milesTenths: 1200,
          ratePence: 55,
          amountMinor: 6600n,
          taxableMinor: 0n,
        },
        {
          band: "above",
          milesTenths: 310,
          ratePence: 25,
          amountMinor: 775n,
          taxableMinor: 0n,
        },
      ],
      totalMinor: 7375n,
      taxableMinor: 0n,
      milesBeforeTenths: 98800,
      milesAfterTenths: 100310,
    });
  });

  it("taxes the part of a company rate above the HMRC rate", () => {
    const quote = quoteMileage({
      vehicle: "car_or_van",
      milesTenths: 1510,
      passengers: 0,
      countedTenths: 98800,
      currency: "GBP",
      rates: CAR_45_45_AGAINST_HMRC_45_25,
      passengerPence: PASSENGERS_5_5,
    });

    expect(quote).toEqual({
      lines: [
        {
          band: "first",
          milesTenths: 1200,
          ratePence: 45,
          amountMinor: 5400n,
          taxableMinor: 0n,
        },
        {
          band: "above",
          milesTenths: 310,
          ratePence: 45,
          amountMinor: 1395n,
          taxableMinor: 620n,
        },
      ],
      totalMinor: 6795n,
      taxableMinor: 620n,
      milesBeforeTenths: 98800,
      milesAfterTenths: 100310,
    });
  });

  it("rounds half a penny away from zero", () => {
    const quote = quoteMileage({
      vehicle: "car_or_van",
      milesTenths: 1,
      passengers: 0,
      countedTenths: 0,
      currency: "GBP",
      rates: CAR_55_25,
      passengerPence: PASSENGERS_5_5,
    });

    expect(quote).toEqual({
      lines: [
        {
          band: "first",
          milesTenths: 1,
          ratePence: 55,
          amountMinor: 6n,
          taxableMinor: 0n,
        },
      ],
      totalMinor: 6n,
      taxableMinor: 0n,
      milesBeforeTenths: 0,
      milesAfterTenths: 1,
    });
  });

  it("prices a motorcycle journey in one line without moving the car counter", () => {
    const quote = quoteMileage({
      vehicle: "motorcycle",
      milesTenths: 100,
      passengers: 0,
      countedTenths: 50000,
      currency: "GBP",
      rates: MOTORCYCLE_24_24,
      passengerPence: PASSENGERS_5_5,
    });

    expect(quote).toEqual({
      lines: [
        {
          band: "first",
          milesTenths: 100,
          ratePence: 24,
          amountMinor: 240n,
          taxableMinor: 0n,
        },
      ],
      totalMinor: 240n,
      taxableMinor: 0n,
      milesBeforeTenths: 50000,
      milesAfterTenths: 50000,
    });
  });

  it("adds a passenger line for each passenger mile after the bands", () => {
    const quote = quoteMileage({
      vehicle: "car_or_van",
      milesTenths: 100,
      passengers: 2,
      countedTenths: 0,
      currency: "GBP",
      rates: CAR_55_25,
      passengerPence: PASSENGERS_5_5,
    });

    expect(quote).toEqual({
      lines: [
        {
          band: "first",
          milesTenths: 100,
          ratePence: 55,
          amountMinor: 550n,
          taxableMinor: 0n,
        },
        {
          band: "passenger",
          milesTenths: 200,
          ratePence: 5,
          amountMinor: 100n,
          taxableMinor: 0n,
        },
      ],
      totalMinor: 650n,
      taxableMinor: 0n,
      milesBeforeTenths: 0,
      milesAfterTenths: 100,
    });
  });

  it("refuses a currency whose minor unit is not one hundredth", () => {
    expect(() =>
      quoteMileage({
        vehicle: "car_or_van",
        milesTenths: 100,
        passengers: 0,
        countedTenths: 0,
        currency: "JPY",
        rates: CAR_55_25,
        passengerPence: PASSENGERS_5_5,
      }),
    ).toThrowError(
      expect.objectContaining({
        code: "INVALID_INPUT",
        fieldErrors: [{ field: "currency", code: "scale" }],
      }),
    );
  });
});

describe("the 10,000-mile year", () => {
  it.each([
    { counted: 99_990, miles: 10, bands: ["first"] },
    { counted: 99_990, miles: 11, bands: ["first", "above"] },
    { counted: 100_000, miles: 1, bands: ["above"] },
  ])("prices $miles tenths after $counted as $bands", ({ counted, miles, bands }) => {
    expect(carQuote(counted, miles).lines.map(({ band }) => band)).toEqual(bands);
  });

  it("pays several journeys across the line what one journey of the same miles pays", () => {
    const journeys = [600, 600, 600];
    let counted = 99_000;
    let paid = 0n;
    for (const miles of journeys) {
      paid += carQuote(counted, miles).totalMinor;
      counted += miles;
    }

    expect(paid).toBe(carQuote(99_000, 1800).totalMinor);
    expect(paid).toBe(6500n);
  });
});

it("counts the claimed miles from 6 April to 5 April", () => {
  const claimed = [
    { spendDate: "2026-04-05", miles: "1000.0" },
    { spendDate: "2026-04-06", miles: "120.5" },
    { spendDate: "2027-04-05", miles: "9.9" },
    { spendDate: "2027-04-06", miles: "1000.0" },
  ];

  expect(countedTenths(claimed, "2026-12-09")).toBe(1304);
  expect(countedTenths(undefined, "2026-12-09")).toBe(0);
});

it("uses each vehicle's latest rate already in effect", () => {
  const old = { vehicle: "car_or_van", effectiveFrom: "2025-04-06" };
  const current = { vehicle: "car_or_van", effectiveFrom: "2026-04-06" };
  const bicycle = { vehicle: "bicycle", effectiveFrom: "2011-04-06" };
  const rates = [current, old, bicycle];

  expect(ratesInForce(rates, "2026-04-06")).toEqual([current, bicycle]);
  expect(ratesInForce(rates, "2026-04-05")).toEqual([old, bicycle]);
  expect(ratesInForce(rates, "2011-04-05")).toEqual([]);
});

it("can only pay a journey whose every line is above zero", () => {
  const quote = carQuote(99_990, 11);
  const [first, above] = quote.lines;

  expect(isPayable(quote)).toBe(true);
  expect(isPayable({ ...quote, lines: [first!, { ...above!, amountMinor: 0n }] })).toBe(false);
  expect(isPayable({ ...quote, lines: [] })).toBe(false);
});

function carQuote(countedTenths: number, milesTenths: number): MileageQuote {
  return quoteMileage({
    vehicle: "car_or_van",
    milesTenths,
    passengers: 0,
    countedTenths,
    currency: "GBP",
    rates: CAR_45_25,
    passengerPence: PASSENGERS_5_5,
  });
}
