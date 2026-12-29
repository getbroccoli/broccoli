import { expect } from "vitest";
import type { Orm } from "@getbroccoli/sdk/db";
import type { Connection } from "@getbroccoli/sdk/db";
import type { HistoryLine } from "@getbroccoli/sdk/records";

import { OWNER } from "./testSecurityContext";
import { employeeServices } from "./services";
import { recordHistory } from "./statelessServices";

/** The employee's history lines, in the order they were recorded. */
export async function employeeHistoryOf(orm: Orm, employeeId: string) {
  return (await recordHistory.read(orm, "employee", employeeId, {})).edges.map(({ node }) => node);
}

/** Replaying every change must reconstruct the stored employee, or empty fields after deletion. */
export async function expectHistoryReplaysTo(orm: Orm, employeeId: string): Promise<void> {
  const lines: HistoryLine[] = [];
  let after: string | null = null;
  do {
    const page: Connection<HistoryLine> = await recordHistory.read(orm, "employee", employeeId, {
      first: 100,
      after,
    });
    lines.push(...page.edges.map(({ node }) => node));
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after !== null);

  const replayed: Record<string, string | null> = {
    firstName: null,
    lastName: null,
    email: null,
    jobTitle: null,
    startDate: null,
    endDate: null,
    manager: null,
    location: null,
  };
  for (const line of lines.reverse()) {
    for (const change of line.changes) {
      expect(replayed[change.field]).toBe(change.oldValue);
      replayed[change.field] = change.newValue;
    }
  }

  const employees = employeeServices(orm);
  const employee = await employees.readEmployee(OWNER, employeeId);
  const startDates = await employees.readStartDates(OWNER, [employeeId]);
  const endDates = await employees.readEndDates(OWNER, [employeeId]);
  const managers = await employees.readManagers(OWNER, [employeeId]);
  expect(replayed).toEqual({
    firstName: employee?.firstName ?? null,
    lastName: employee?.lastName ?? null,
    email: employee?.email ?? null,
    jobTitle: employee?.jobTitle ?? null,
    startDate: startDates.get(employeeId) ?? null,
    endDate: endDates.get(employeeId) ?? null,
    manager: managers.get(employeeId)?.id ?? null,
    location: employee?.locationId ?? null,
  });
}
