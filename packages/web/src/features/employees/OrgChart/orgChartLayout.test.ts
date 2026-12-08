import { assert, expect, it } from "vitest";

import { layoutOrgChart, type OrgChartPosition, ROOT_ROW_SIZE } from "./orgChartLayout";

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

  expectRowsOfFour(positions, ids);
});

it("wraps people without reporting lines into rows of four next to a team", () => {
  const loners = ["ann", "ben", "cal", "dan", "eve", "hal", "ivy", "jon", "kai"];
  const ids = ["ann", "ben", "cal", "dan", "eve", "fay", "gia", "hal", "ivy", "jon", "kai"];
  const childIds = new Map([["fay", ["gia"]]]);

  const { positions } = layoutOrgChart(ids, childIds);

  expectRowsOfFour(positions, loners);
});

it("places people without reporting lines below the teams", () => {
  const loners = ["ann", "ben", "cal", "dan", "eve", "hal", "ivy", "jon", "kai"];
  const ids = ["ann", "ben", "cal", "dan", "eve", "fay", "gia", "hal", "ivy", "jon", "kai"];
  const childIds = new Map([["fay", ["gia"]]]);

  const { positions } = layoutOrgChart(ids, childIds);

  const manager = positions.get("fay");
  const report = positions.get("gia");
  assert(manager && report);
  expect(report.y).toBeGreaterThan(manager.y);
  for (const id of loners) {
    expect(positions.get(id)?.y, `${id} should be below the team`).toBeGreaterThan(report.y);
  }
});

it("keeps a team's reports on one row next to people without reporting lines", () => {
  const ids = ["ann", "fay", "gia", "hal", "ivy", "zoe"];
  const childIds = new Map([["fay", ["gia", "hal", "ivy"]]]);

  const { positions } = layoutOrgChart(ids, childIds);

  const firstReport = positions.get("gia");
  assert(firstReport);
  expect(positions.get("hal")?.y).toBe(firstReport.y);
  expect(positions.get("ivy")?.y).toBe(firstReport.y);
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

/** Expects the ids in rows of ROOT_ROW_SIZE, left to right then top to bottom, in their order. */
function expectRowsOfFour(positions: Map<string, OrgChartPosition>, ids: readonly string[]) {
  expect(ROOT_ROW_SIZE).toBe(4);
  for (const [index, id] of ids.slice(1).entries()) {
    const previousId = ids[index];
    assert(previousId);
    const previous = positions.get(previousId);
    const current = positions.get(id);
    assert(previous && current);
    if ((index + 1) % ROOT_ROW_SIZE === 0) {
      expect(current.y, `${id} should start a new row`).toBeGreaterThan(previous.y);
    } else {
      expect(current.y, `${id} should share ${previousId}'s row`).toBe(previous.y);
      expect(current.x, `${id} should be right of ${previousId}`).toBeGreaterThan(previous.x);
    }
  }
}
