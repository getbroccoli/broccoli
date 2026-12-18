import { describe, expect, it } from "vitest";

import { quoteMileage } from "./mileagePrice";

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
