import { assert, expect, it } from "vitest";

import { layoutOrgChart, ROOT_ROW_SIZE } from "./orgChartLayout";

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

it("keeps root teams and every manager's direct reports in order", () => {
  const ids = ["root-a", "ada", "bea", "fay", "gia", "root-b", "hal", "ida"];
  const childIds = new Map([
    ["root-a", ["ada", "bea"]],
    ["root-b", ["hal", "ida"]],
    ["bea", ["fay", "gia"]],
  ]);

  const { positions } = layoutOrgChart(ids, childIds);

  const rootA = positions.get("root-a");
  const rootB = positions.get("root-b");
  assert(rootA && rootB);
  expect(rootA.x).toBeLessThan(rootB.x);
  for (const [managerId, reports] of childIds) {
    for (const [index, rightId] of reports.slice(1).entries()) {
      const leftId = reports[index];
      assert(leftId);
      const left = positions.get(leftId);
      const right = positions.get(rightId);
      assert(left && right);
      expect(left.x, `${leftId} should be left of ${rightId} under ${managerId}`).toBeLessThan(
        right.x,
      );
    }
  }
});

it("wraps people without reporting lines into rows of four in shown order", () => {
  const ids = Array.from({ length: 9 }, (_, index) => `employee-${index + 1}`);

  const { positions } = layoutOrgChart(ids, new Map());

  expect(ROOT_ROW_SIZE).toBe(4);
  for (const [index, id] of ids.slice(1).entries()) {
    const previousId = ids[index];
    assert(previousId);
    const previous = positions.get(previousId);
    const current = positions.get(id);
    assert(previous && current);
    if ((index + 1) % ROOT_ROW_SIZE === 0) {
      expect(current.y).toBeGreaterThan(previous.y);
    } else {
      expect(current.y).toBe(previous.y);
      expect(current.x).toBeGreaterThan(previous.x);
    }
  }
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
