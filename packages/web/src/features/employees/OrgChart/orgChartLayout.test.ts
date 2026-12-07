import { assert, expect, it } from "vitest";

import { layoutOrgChart } from "./orgChartLayout";

it("places a manager above their reports", () => {
  const ids = ["manager", "report-a", "report-b"];
  const childIds = new Map([["manager", ["report-a", "report-b"]]]);

  const { positions } = layoutOrgChart(ids, childIds);

  const manager = positions.get("manager");
  assert(manager);
  expect(positions.get("report-a")?.y).toBeGreaterThan(manager.y);
  expect(positions.get("report-b")?.y).toBeGreaterThan(manager.y);
});

it("places siblings on one row from left to right in child order", () => {
  const ids = ["manager", "report-a", "report-b"];
  const childIds = new Map([["manager", ["report-b", "report-a"]]]);

  const { positions } = layoutOrgChart(ids, childIds);

  const left = positions.get("report-b");
  const right = positions.get("report-a");
  assert(left && right);
  expect(left.y).toBe(right.y);
  expect(left.x).toBeLessThan(right.x);
});

it("keeps a team of twelve direct reports on one row", () => {
  const reports = Array.from({ length: 12 }, (_, index) => `report-${index + 1}`);
  const ids = ["manager", ...reports];
  const childIds = new Map([["manager", reports]]);

  const { positions } = layoutOrgChart(ids, childIds);

  const firstReport = positions.get("report-1");
  assert(firstReport);
  expect(reports.map((id) => positions.get(id)?.y)).toEqual(reports.map(() => firstReport.y));
});

it("returns the same layout for the same input", () => {
  const ids = ["manager", "report-a", "report-b"];
  const childIds = new Map([["manager", ["report-b", "report-a"]]]);

  const first = layoutOrgChart(ids, childIds);
  const second = layoutOrgChart(ids, childIds);

  expect(second).toEqual(first);
});
