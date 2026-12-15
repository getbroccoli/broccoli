process.env.TZ = "America/Los_Angeles";

import { expect, it } from "vitest";

import { agentActivityExactTime, agentActivityTime } from "./agentActivityTime";

it("says just now for a call less than a minute ago", () => {
  expect(
    agentActivityTime("2026-12-15T17:21:01.000Z", new Date("2026-12-15T17:22:00.000Z"), "UTC"),
  ).toBe("Just now");
});

it("says just now for a call slightly in the future", () => {
  expect(
    agentActivityTime("2026-12-15T17:22:30.000Z", new Date("2026-12-15T17:22:00.000Z"), "UTC"),
  ).toBe("Just now");
});

it("shows the time for a call exactly a minute ago", () => {
  expect(
    agentActivityTime("2026-12-15T17:21:00.000Z", new Date("2026-12-15T17:22:00.000Z"), "UTC"),
  ).toBe("17:21");
});

it("shows a leading zero in a morning time", () => {
  expect(
    agentActivityTime("2026-12-15T05:04:00.000Z", new Date("2026-12-15T18:00:00.000Z"), "UTC"),
  ).toBe("05:04");
});

it("shows yesterday with its time for the previous calendar day", () => {
  expect(
    agentActivityTime("2026-12-14T18:40:00.000Z", new Date("2026-12-15T09:00:00.000Z"), "UTC"),
  ).toBe("Yesterday, 18:40");
});

it("shows just now for a call less than a minute before midnight", () => {
  expect(
    agentActivityTime("2026-12-14T23:59:50.000Z", new Date("2026-12-15T00:00:30.000Z"), "UTC"),
  ).toBe("Just now");
});

it("shows yesterday across a midnight boundary", () => {
  expect(
    agentActivityTime("2026-12-14T23:55:00.000Z", new Date("2026-12-15T00:05:00.000Z"), "UTC"),
  ).toBe("Yesterday, 23:55");
});

it("shows an older call with its day, short month and time", () => {
  expect(
    agentActivityTime("2026-12-12T14:20:00.000Z", new Date("2026-12-15T12:00:00.000Z"), "UTC"),
  ).toBe("12 Dec, 14:20");
});

it("omits the year from an older call even in another year", () => {
  expect(
    agentActivityTime("2025-12-12T14:20:00.000Z", new Date("2026-01-02T12:00:00.000Z"), "UTC"),
  ).toBe("12 Dec, 14:20");
});

it("uses the requested time zone for the calendar day and time", () => {
  expect(
    agentActivityTime(
      "2026-12-15T07:00:00.000Z",
      new Date("2026-12-15T12:00:00.000Z"),
      "America/Los_Angeles",
    ),
  ).toBe("Yesterday, 23:00");
});

it("uses the browser time zone when none is requested", () => {
  expect(agentActivityTime("2026-12-15T07:00:00.000Z", new Date("2026-12-15T12:00:00.000Z"))).toBe(
    "Yesterday, 23:00",
  );
});

it("shows the exact time to the second", () => {
  expect(agentActivityExactTime("2026-12-15T17:18:42.000Z", "UTC")).toBe("17:18:42");
});

it("shows leading zeros in the exact time", () => {
  expect(agentActivityExactTime("2026-12-15T05:04:09.000Z", "UTC")).toBe("05:04:09");
});

it("shows the exact time in the requested time zone", () => {
  expect(agentActivityExactTime("2026-12-15T17:18:42.000Z", "America/Los_Angeles")).toBe(
    "09:18:42",
  );
});

it("uses the browser time zone for the exact time when none is requested", () => {
  expect(agentActivityExactTime("2026-12-15T17:18:42.000Z")).toBe("09:18:42");
});
