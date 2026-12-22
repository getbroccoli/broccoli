import { expect, it } from "vitest";

import {
  NEW_PER_DIEM,
  perDiemInput,
  perDiemPeriods,
  perDiemRows,
  perDiemValuesOf,
  withTripChange,
} from "./perDiemValues";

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

it.each(["", "2027-01-04T06:10"])(
  "sends an unfinished trip for draft validation when Leave is '%s' and Return is missing",
  (leaveAt) => {
    const values = { ...NEW_PER_DIEM, description: "Workshop", leaveAt };

    expect(perDiemInput(values)).toMatchObject({ description: "Workshop", leaveAt, returnAt: "" });
  },
);

it("loads each saved period's place and meals", () => {
  const values = perDiemValuesOf(savedTrip);

  expect(values.days).toEqual([
    { placeId: PARIS, meals: [] },
    { placeId: BERLIN, meals: ["BREAKFAST"] },
  ]);
});

it("keeps saved periods that differ from the trip when another field changes", () => {
  const values = { ...perDiemValuesOf(savedTrip), description: "Workshop" };

  expect(perDiemInput(values).days).toEqual([
    { placeId: PARIS, meals: [] },
    { placeId: BERLIN, meals: ["BREAKFAST"] },
  ]);
});

it("leaves the periods out when each has the trip's place and meals", () => {
  const values = { ...perDiemValuesOf(savedTrip), days: [] };

  expect(perDiemInput(values).days).toBeUndefined();
});

it("gives a period added by a later return the trip's place and meals", () => {
  const values = { ...perDiemValuesOf(savedTrip), returnAt: "2027-01-06T12:00" };

  expect(perDiemInput(values).days?.[2]).toEqual({ placeId: PARIS, meals: [] });
});

it("keeps each period's row, with its place and meals, when no price came back", () => {
  const rows = perDiemRows(perDiemValuesOf(savedTrip), []);

  expect(rows.map(({ day, line }) => ({ day, line }))).toEqual([
    { day: { placeId: PARIS, meals: [] }, line: undefined },
    { day: { placeId: BERLIN, meals: ["BREAKFAST"] }, line: undefined },
  ]);
});

it("moves only the periods that had the trip's destination to the new one", () => {
  const values = withTripChange(perDiemValuesOf(savedTrip), { placeId: ROME });

  expect(values.days.map(({ placeId }) => placeId)).toEqual([ROME, BERLIN]);
});

it("ticks a trip meal only on the periods that had the trip's meals", () => {
  const values = withTripChange(perDiemValuesOf(savedTrip), { meals: ["LUNCH"] });

  expect(values.days).toEqual([
    { placeId: PARIS, meals: ["LUNCH"] },
    { placeId: BERLIN, meals: ["BREAKFAST"] },
  ]);
});

const PARIS = "0193a000-0000-7000-8000-000000000001";
const BERLIN = "0193a000-0000-7000-8000-000000000002";
const ROME = "0193a000-0000-7000-8000-000000000003";

const savedTrip: Parameters<typeof perDiemValuesOf>[0] = {
  description: null,
  perDiem: { leaveAt: "2027-01-04T06:10", returnAt: "2027-01-05T22:40", placeId: PARIS, meals: [] },
  lines: [
    { perDiemPlaceId: PARIS, meals: [] },
    { perDiemPlaceId: BERLIN, meals: ["BREAKFAST"] },
  ],
};
