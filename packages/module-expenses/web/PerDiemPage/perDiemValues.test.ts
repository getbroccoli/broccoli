import { expect, it } from "vitest";

import { perDiemInput, perDiemPeriods, perDiemValuesOf } from "./perDiemValues";

it("splits a trip into 24 hours from leaving, the last period being what is left", () => {
  expect(perDiemPeriods("2027-01-04T06:10", "2027-01-05T22:40")).toEqual([
    { start: "2027-01-04T06:10", end: "2027-01-05T06:10" },
    { start: "2027-01-05T06:10", end: "2027-01-05T22:40" },
  ]);
});

it("has no periods until Return is after Leave", () => {
  expect(perDiemPeriods("2027-01-04T06:10", "2027-01-04T06:10")).toEqual([]);
  expect(perDiemPeriods("2027-01-04T06:10", "")).toEqual([]);
});

it("loads each saved period's place and meals", () => {
  const values = perDiemValuesOf(savedTrip);

  expect(values.days).toEqual([
    { placeId: PARIS, meals: [] },
    { placeId: BERLIN, meals: ["BREAKFAST"] },
  ]);
});

it("keeps saved periods that differ from the trip when another field changes", () => {
  const values = { ...perDiemValuesOf(savedTrip), description: "Workshop" };

  expect(perDiemInput(values)?.days).toEqual([
    { placeId: PARIS, meals: [] },
    { placeId: BERLIN, meals: ["BREAKFAST"] },
  ]);
});

it("leaves the periods out when each has the trip's place and meals", () => {
  const values = { ...perDiemValuesOf(savedTrip), days: [] };

  expect(perDiemInput(values)?.days).toBeUndefined();
});

it("gives a period added by a later return the trip's place and meals", () => {
  const values = { ...perDiemValuesOf(savedTrip), returnAt: "2027-01-06T12:00" };

  expect(perDiemInput(values)?.days?.[2]).toEqual({ placeId: PARIS, meals: [] });
});

const PARIS = "0193a000-0000-7000-8000-000000000001";
const BERLIN = "0193a000-0000-7000-8000-000000000002";

const savedTrip: Parameters<typeof perDiemValuesOf>[0] = {
  description: null,
  perDiem: { leaveAt: "2027-01-04T06:10", returnAt: "2027-01-05T22:40", placeId: PARIS, meals: [] },
  lines: [
    { perDiemPlaceId: PARIS, meals: [] },
    { perDiemPlaceId: BERLIN, meals: ["BREAKFAST"] },
  ],
};
