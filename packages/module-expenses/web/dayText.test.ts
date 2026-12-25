import { afterEach, expect, it, vi } from "vitest";

import { dayText } from "./dayText";

afterEach(() => {
  vi.useRealTimers();
});

it("names the year only for a day of another year", () => {
  vi.useFakeTimers({ now: new Date("2027-01-04T12:00:00Z") });

  expect(dayText("2027-01-03")).toBe("Sun 3 Jan");
  expect(dayText("2026-12-16")).toBe("16 Dec 2026");
});
