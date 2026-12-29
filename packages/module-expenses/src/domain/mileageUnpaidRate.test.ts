import { expect, it } from "vitest";

import { isPastFullRate, isPayable, quoteMileage } from "./mileagePrice";

const RATES = {
  hmrcFirstPence: 55,
  hmrcAbovePence: 25,
  companyFirstPence: 55,
  companyAbovePence: 25,
};

/** 20 miles by car, half of them past 10,000. */
const CROSSING = {
  vehicle: "car_or_van" as const,
  milesTenths: 200,
  passengers: 0,
  countedTenths: 99_900,
  currency: "GBP",
  rates: RATES,
  passengerPence: { hmrc: 5, company: 5 },
};

it("leaves out the passengers a company pays nothing for", () => {
  const quote = quoteMileage({
    ...CROSSING,
    countedTenths: 0,
    passengers: 1,
    passengerPence: { hmrc: 5, company: 0 },
  });

  expect(quote.lines).toMatchObject([{ band: "first", amountMinor: 1_100n }]);
  expect(quote.totalMinor).toBe(1_100n);
  expect(isPayable(quote)).toBe(true);
});

it("pays only the miles before the limit when the rate after it is nothing", () => {
  const quote = quoteMileage({ ...CROSSING, rates: { ...RATES, companyAbovePence: 0 } });

  expect(quote.lines).toMatchObject([{ band: "first", milesTenths: 100, amountMinor: 550n }]);
  expect(isPastFullRate("car_or_van", quote)).toBe(true);
});

it("cannot pay a journey when every rate is nothing", () => {
  const rates = { ...RATES, companyFirstPence: 0, companyAbovePence: 0 };

  expect(isPayable(quoteMileage({ ...CROSSING, rates }))).toBe(false);
});

it("passes the full rate only by car, and only after 10,000 miles", () => {
  const upTo = quoteMileage({ ...CROSSING, milesTenths: 100 });
  const past = quoteMileage({ ...CROSSING, milesTenths: 101 });

  expect(isPastFullRate("car_or_van", upTo)).toBe(false);
  expect(isPastFullRate("car_or_van", past)).toBe(true);
  expect(isPastFullRate("motorcycle", past)).toBe(false);
});
