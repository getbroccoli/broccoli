import type { Transact } from "@getbroccoli/sdk/db";

import { expect, OWNER, recordHistory, recordsHandle, signedIn, test } from "#test/support";
import { createRecordHistoryReaderService } from "../../../core/records";
import { employeeRecordType } from ".";

test("hides a colleague's working week and terms in their history", async ({
  orm,
  seed,
  transact,
}) => {
  const colleague = await seed.employee();
  const employee = await seed.employee();
  await appendWeekAndTerms(transact, employee.id);
  const ctx = signedIn(orm, { employeeId: colleague.id, profiles: ["EMPLOYEE"] });
  const records = recordsHandle(orm, { employee: employeeRecordType(orm) });

  const page = await records.readHistory(ctx, "employee", employee.id, {});

  const hidden = {
    oldValue: null,
    newValue: null,
    oldLabel: null,
    newLabel: null,
    oldHidden: true,
    newHidden: true,
  };
  expect(page.edges).toMatchObject([
    {
      node: {
        changes: [
          { field: "workingWeek", ...hidden },
          { field: "terms", ...hidden },
        ],
      },
    },
  ]);
});

test.for(["employee", "manager"] as const)(
  "shows working week and terms history to the %s",
  async (who, { orm, seed, transact }) => {
    const employee = await seed.employee();
    const reader = who === "employee" ? employee : await seed.employee();
    if (who === "manager") await seed.manager(employee.id, reader.id);
    await appendWeekAndTerms(transact, employee.id);
    const ctx = signedIn(orm, { employeeId: reader.id, profiles: ["EMPLOYEE"] });
    const records = recordsHandle(orm, { employee: employeeRecordType(orm) });

    const page = await records.readHistory(ctx, "employee", employee.id, {});

    expect(page.edges).toMatchObject([
      {
        node: {
          changes: changes.map((change) => ({ ...change, oldHidden: false, newHidden: false })),
        },
      },
    ]);
  },
);

test("ignores hidden working week and terms changes when filtering a colleague's history", async ({
  orm,
  seed,
  transact,
}) => {
  const colleague = await seed.employee();
  const employee = await seed.employee();
  await appendWeekAndTerms(transact, employee.id);
  const ctx = signedIn(orm, { employeeId: colleague.id, profiles: ["EMPLOYEE"] });
  const reader = createRecordHistoryReaderService(orm, { employee: employeeRecordType(orm) });

  const page = await reader.readHistory(ctx, "employee", employee.id, {
    changingAnyOf: ["terms", "workingWeek"],
  });

  expect(page.edges).toEqual([]);
});

const changes = [
  {
    field: "workingWeek",
    oldValue: '{"week":{"minutes":[480,480,480,480,480,0,0]}}',
    newValue: '{"week":{"minutes":[480,480,480,480,0,0,0]}}',
  },
  {
    field: "terms",
    oldValue: '{"termsId":"a"}',
    newValue: '{"termsId":"b"}',
    oldLabel: "Full-time",
    newLabel: "Part-time",
  },
];

function appendWeekAndTerms(transact: Transact, employeeId: string) {
  return transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: "employee",
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [{ recordId: employeeId, changes }],
    }),
  );
}
