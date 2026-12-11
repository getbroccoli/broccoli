import type { Transact } from "@getbroccoli/sdk/db";
import type { HistoryLine } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { expect, OWNER, recordHistory, signedIn, test } from "#test/support";
import {
  createRecordHistoryReaderService,
  type RecordHistoryReaderService,
} from "../../../core/records";

import { employeeRecordType } from ".";

test("hides a colleague's working week and terms in their history", async ({
  orm,
  seed,
  transact,
}) => {
  const reader = await seed.employee({ firstName: "Mia" });
  const peer = await seed.employee({ firstName: "Ann" });
  await appendWeekAndTerms(transact, peer.id);
  const ctx = signedIn(orm, { employeeId: reader.id, profiles: ["EMPLOYEE"] });
  const history = createRecordHistoryReaderService(orm, { employee: employeeRecordType(orm) });

  const lines = await readVisible(history, ctx, peer.id);

  expect(changeOf(lines, "workingWeek")).toMatchObject({
    oldValue: null,
    newValue: null,
    oldHidden: true,
    newHidden: true,
  });
  expect(changeOf(lines, "terms")).toMatchObject({
    oldValue: null,
    newValue: null,
    oldLabel: null,
    newLabel: null,
    oldHidden: true,
    newHidden: true,
  });
});

test("shows a report's working week and terms in their history", async ({
  orm,
  seed,
  transact,
}) => {
  const manager = await seed.employee({ firstName: "Mia" });
  const report = await seed.employee({ firstName: "Ann" });
  await seed.manager(report.id, manager.id);
  await appendWeekAndTerms(transact, report.id);
  const ctx = signedIn(orm, { employeeId: manager.id, profiles: ["EMPLOYEE"] });
  const history = createRecordHistoryReaderService(orm, { employee: employeeRecordType(orm) });

  const lines = await readVisible(history, ctx, report.id);

  expect(changeOf(lines, "workingWeek")).toMatchObject({ oldHidden: false, newHidden: false });
  expect(changeOf(lines, "terms")).toMatchObject({ oldHidden: false, newHidden: false });
});

test("shows the caller's own working week and terms in their history", async ({
  orm,
  seed,
  transact,
}) => {
  const employee = await seed.employee({ firstName: "Mia" });
  await appendWeekAndTerms(transact, employee.id);
  const ctx = signedIn(orm, { employeeId: employee.id, profiles: ["EMPLOYEE"] });
  const history = createRecordHistoryReaderService(orm, { employee: employeeRecordType(orm) });

  const lines = await readVisible(history, ctx, employee.id);

  expect(changeOf(lines, "workingWeek")).toMatchObject({ oldHidden: false, newHidden: false });
  expect(changeOf(lines, "terms")).toMatchObject({ oldHidden: false, newHidden: false });
});

test("ignores a hidden field when filtering a colleague's history", async ({
  orm,
  seed,
  transact,
}) => {
  const reader = await seed.employee({ firstName: "Mia" });
  const peer = await seed.employee({ firstName: "Ann" });
  await appendWeekAndTerms(transact, peer.id);
  const ctx = signedIn(orm, { employeeId: reader.id, profiles: ["EMPLOYEE"] });
  const history = createRecordHistoryReaderService(orm, { employee: employeeRecordType(orm) });

  const page = await history.readHistory(ctx, "employee", peer.id, {
    changingAnyOf: ["workingWeek"],
  });

  expect(page.edges).toEqual([]);
});

async function readVisible(
  history: RecordHistoryReaderService,
  ctx: SecurityContext,
  employeeId: string,
) {
  const page = await history.readHistory(ctx, "employee", employeeId, {});
  return history.hideOutOfScopeReferences(
    ctx,
    page.edges.map(({ node }) => node),
  );
}

function changeOf(lines: readonly HistoryLine[], field: string) {
  return lines.flatMap(({ changes }) => changes).find((change) => change.field === field)!;
}

async function appendWeekAndTerms(transact: Transact, employeeId: string) {
  await transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: "employee",
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [
        {
          recordId: employeeId,
          changes: [
            {
              field: "workingWeek",
              oldValue: '{"week":{"minutes":[1,2,3,4,5,0,0]}}',
              newValue: '{"week":{"minutes":[2,3,4,5,6,0,0]}}',
            },
            {
              field: "terms",
              oldValue: '{"termsId":"a"}',
              newValue: '{"termsId":"b"}',
              oldLabel: "Senior Engineer",
              newLabel: "Part-time Engineer",
            },
          ],
        },
      ],
    }),
  );
}
