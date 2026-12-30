import { describe, expect, it } from "vitest";

import { mileageAutosave } from "./mileageAutosave";
import type { MileageValues } from "./mileageValues";

const journey: MileageValues = {
  origin: "Leeds",
  destination: "York",
  returnJourney: false,
  miles: "25.5",
  vehicle: "CAR_OR_VAN",
  passengers: "0",
  spendDate: "2026-03-02",
  purpose: "",
};

describe("a journey's problems", () => {
  it("has none once it is complete", () => {
    expect(mileageAutosave.problems(journey)).toEqual({});
  });

  it.each<[keyof MileageValues, string]>([
    ["origin", " "],
    ["destination", ""],
    ["miles", "0"],
    ["passengers", "9"],
    ["passengers", "two"],
  ])("names %s when it is %j", (field, text) => {
    expect(Object.keys(mileageAutosave.problems({ ...journey, [field]: text }))).toEqual([field]);
  });
});

describe("a journey's picks", () => {
  it.each<Partial<MileageValues>>([
    { returnJourney: true },
    { vehicle: "BICYCLE" },
    { spendDate: "2026-03-01" },
  ])("include %j", (change) => {
    expect(mileageAutosave.isPick(journey, { ...journey, ...change })).toBe(true);
  });

  it.each<Partial<MileageValues>>([{ origin: "Hull" }, { miles: "30" }, { passengers: "1" }])(
    "leave out %j",
    (change) => {
      expect(mileageAutosave.isPick(journey, { ...journey, ...change })).toBe(false);
    },
  );
});
