process.env.TZ = "America/Los_Angeles";

import { expect, it } from "vitest";

import { groupByDay } from "./historyLines";

it("groups consecutive lines by day without changing their order", () => {
  const newest = { id: "newest", occurredAt: "2026-10-23T18:00:00Z" };
  const earlier = { id: "earlier", occurredAt: "2026-10-23T10:00:00Z" };
  const yesterday = { id: "yesterday", occurredAt: "2026-10-22T12:00:00Z" };

  const groups = groupByDay([newest, earlier, yesterday], new Date("2026-10-23T20:00:00Z"), "UTC");

  expect(groups).toEqual([
    { label: "Today", lines: [newest, earlier] },
    { label: "Yesterday", lines: [yesterday] },
  ]);
});

it("uses the browser time zone when none is supplied", () => {
  const evening = { occurredAt: "2026-10-23T01:00:00Z" };

  const groups = groupByDay([evening], new Date("2026-10-23T12:00:00Z"));

  expect(groups).toEqual([{ label: "Yesterday", lines: [evening] }]);
});

it("uses calendar days across a daylight saving change in the requested zone", () => {
  const yesterday = { occurredAt: "2026-03-07T20:00:00Z" };

  const groups = groupByDay([yesterday], new Date("2026-03-09T06:30:00Z"), "America/Los_Angeles");

  expect(groups).toEqual([{ label: "Yesterday", lines: [yesterday] }]);
});

it("labels older days with a short month and a year only outside the current year", () => {
  const thisYear = { occurredAt: "2026-10-21T12:00:00Z" };
  const lastYear = { occurredAt: "2025-10-21T12:00:00Z" };

  const groups = groupByDay([thisYear, lastYear], new Date("2026-10-23T12:00:00Z"), "UTC");

  expect(groups).toEqual([
    { label: "21 Oct", lines: [thisYear] },
    { label: "21 Oct 2025", lines: [lastYear] },
  ]);
});

it("returns no day groups without history lines", () => {
  const groups = groupByDay([], new Date("2026-10-23T12:00:00Z"), "UTC");

  expect(groups).toEqual([]);
});
