process.env.TZ = "America/Los_Angeles";

import { expect, it } from "vitest";

import {
  agentActivityExactDateTime,
  agentActivityExactTime,
  agentActivityNextTimeChange,
  agentActivitySpansDays,
  agentActivityTime,
  lastUsedTime,
} from "./agentActivityTime";

const DAY_MS = 24 * 60 * 60 * 1000;

const callAt = (now: Date, offsetMs: number) => ({
  calledAt: new Date(now.getTime() + offsetMs).toISOString(),
});

const nextMidnightDelay = (now: Date) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();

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

it("shows the exact date and time to the second", () => {
  expect(agentActivityExactDateTime("2026-12-15T17:18:42.000Z", "UTC")).toBe("15 Dec, 17:18:42");
});

it("shows leading zeros in the exact date and time", () => {
  expect(agentActivityExactDateTime("2026-12-05T05:04:09.000Z", "UTC")).toBe("5 Dec, 05:04:09");
});

it("shows the exact date and time in the requested time zone", () => {
  expect(agentActivityExactDateTime("2026-12-15T17:18:42.000Z", "America/Los_Angeles")).toBe(
    "15 Dec, 09:18:42",
  );
});

it("does not span days without calls", () => {
  expect(agentActivitySpansDays([])).toBe(false);
});

it("does not span days for a single call", () => {
  const calls = [{ calledAt: "2026-12-15T17:00:00.000Z" }];

  expect(agentActivitySpansDays(calls)).toBe(false);
});

it("does not span days for calls on the same local day", () => {
  const calls = [
    { calledAt: "2026-12-15T17:00:00.000Z" },
    { calledAt: "2026-12-15T20:00:00.000Z" },
  ];

  expect(agentActivitySpansDays(calls)).toBe(false);
});

it("spans days for calls on different local days in the requested time zone", () => {
  const calls = [
    { calledAt: "2026-12-15T07:00:00.000Z" },
    { calledAt: "2026-12-15T09:00:00.000Z" },
  ];

  expect(agentActivitySpansDays(calls, "America/Los_Angeles")).toBe(true);
});

it("returns null next time change without calls", () => {
  const now = new Date("2026-12-15T20:00:00.000Z");

  expect(agentActivityNextTimeChange([], now)).toBeNull();
});

it("returns the time until a call 30 seconds old stops saying just now", () => {
  const now = new Date("2026-12-15T20:00:00.000Z");

  expect(agentActivityNextTimeChange([callAt(now, -30_000)], now)).toBe(30_000);
});

it("returns the earliest just-now expiry among calls", () => {
  const now = new Date("2026-12-15T20:00:00.000Z");
  const calls = [callAt(now, -50_000), callAt(now, -20_000)];

  expect(agentActivityNextTimeChange(calls, now)).toBe(10_000);
});

it("returns the time until local midnight for a call older than a minute", () => {
  const now = new Date("2026-12-15T20:00:00.000Z");
  const calls = [callAt(now, -2 * 60_000)];

  expect(agentActivityNextTimeChange(calls, now)).toBe(nextMidnightDelay(now));
});

it("returns the time until local midnight when no call still says just now", () => {
  const now = new Date("2026-12-15T20:00:00.000Z");
  const calls = [callAt(now, -5 * 60_000), callAt(now, -2 * 60 * 60_000)];

  expect(agentActivityNextTimeChange(calls, now)).toBe(nextMidnightDelay(now));
});

it("returns the time until a future call stops saying just now", () => {
  const now = new Date("2026-12-15T20:00:00.000Z");
  const calls = [callAt(now, 30_000)];

  expect(agentActivityNextTimeChange(calls, now)).toBe(90_000);
});

it("returns the time until the earliest 30-day retention expiry", () => {
  const now = new Date("2026-12-15T20:00:00.000Z");
  const calls = [callAt(now, -(30 * DAY_MS - 60 * 60 * 1000))];

  expect(agentActivityNextTimeChange(calls, now)).toBe(3_600_000);
});

it("ignores an already expired call for the retention timer", () => {
  const now = new Date("2026-12-15T20:00:00.000Z");
  const calls = [callAt(now, -30 * DAY_MS - 1)];

  expect(agentActivityNextTimeChange(calls, now)).toBe(nextMidnightDelay(now));
});

it.each([
  ["2026-12-15T17:21:30.000Z", "just now"],
  ["2026-12-15T05:04:00.000Z", "today, 05:04"],
  ["2026-12-14T18:40:00.000Z", "yesterday, 18:40"],
  ["2026-12-02T10:00:00.000Z", "2 Dec"],
])("says when something was last used at %s", (usedAt, words) => {
  expect(lastUsedTime(usedAt, new Date("2026-12-15T17:22:00.000Z"), "UTC")).toBe(words);
});
