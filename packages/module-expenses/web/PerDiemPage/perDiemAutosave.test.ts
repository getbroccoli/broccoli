import { describe, expect, it } from "vitest";

import { perDiemAutosave } from "./perDiemAutosave";
import type { PerDiemValues } from "./perDiemValues";

const trip: PerDiemValues = {
  description: "Client visit",
  leaveAt: "2026-03-02T09:00",
  returnAt: "2026-03-03T17:00",
  placeId: null,
  meals: [],
  days: [],
};

describe("a trip's problems", () => {
  it("has none once it is complete", () => {
    expect(perDiemAutosave.problems(trip)).toEqual({});
  });

  it.each([
    ["leaveAt", { leaveAt: "" }],
    ["returnAt", { returnAt: "" }],
    ["returnAt", { returnAt: trip.leaveAt }],
    ["returnAt", { returnAt: "2026-05-03T17:00" }],
  ])("names %s for %j", (field, change) => {
    expect(Object.keys(perDiemAutosave.problems({ ...trip, ...change }))).toEqual([field]);
  });
});

describe("a trip's picks", () => {
  it.each<Partial<PerDiemValues>>([
    { leaveAt: "2026-03-01T09:00" },
    { returnAt: "2026-03-04T17:00" },
    { placeId: "paris" },
    { meals: ["LUNCH"] },
    { days: [{ placeId: "paris", meals: [] }] },
  ])("include %j", (change) => {
    expect(perDiemAutosave.isPick(trip, { ...trip, ...change })).toBe(true);
  });

  it.each<Partial<PerDiemValues>>([
    { description: "Client" },
    { leaveAt: "2026-03-02T10:00" },
    { returnAt: "2026-03-03T18:00" },
  ])("leave out the typed %j", (change) => {
    expect(perDiemAutosave.isPick(trip, { ...trip, ...change })).toBe(false);
  });
});
