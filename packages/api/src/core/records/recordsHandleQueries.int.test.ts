import { queryCounter } from "@getbroccoli/sdk/testing";

import { expect, recordsHandle, signedIn, test, testTransactor } from "#test/support";

test("appending history uses the same query count for one record and a hundred", async ({
  orm,
  seed,
}) => {
  const records = recordsHandle(orm);
  const counter = queryCounter(orm);
  const transact = testTransactor(counter.orm);
  const entries = (await seed.employees(100)).map(({ id, firstName }) => ({
    recordId: id,
    changes: [{ field: "firstName", oldValue: null, newValue: firstName }],
  }));
  const append = (batch: typeof entries) => {
    const ctx = signedIn(counter.orm, { employeeId: null, profiles: ["OWNER"] });
    return transact((tx) =>
      counter.count(() =>
        records.trusted(tx).appendHistory(ctx, {
          recordType: "employee",
          operation: "CREATED",
          cause: { kind: "EDITED_DIRECTLY" },
          records: batch,
        }),
      ),
    );
  };

  const one = await append(entries.slice(0, 1));
  const hundred = await append(entries);

  expect(one.queries).toBeGreaterThan(0);
  expect(hundred.queries).toBe(one.queries);
  expect(one.result).toMatchObject(entries.slice(0, 1));
  expect(hundred.result).toMatchObject(entries);
});

test("checking write modes uses the same query count for one report and a hundred", async ({
  orm,
  seed,
}) => {
  const manager = await seed.employee();
  const ids = (await seed.employees(100)).map(({ id }) => id);
  for (const id of ids) await seed.manager(id, manager.id);
  const records = recordsHandle(orm);
  const counter = queryCounter(orm);
  const check = (subjects: string[]) => {
    const ctx = signedIn(counter.orm, {
      employeeId: manager.id,
      grants: [
        {
          key: "example.create.all_reports",
          object: "example",
          actions: ["create"],
          scope: "all_reports",
        },
      ],
    });
    return counter.count(() => records.writeModes(ctx, "example", "create", subjects));
  };

  const one = await check(ids.slice(0, 1));
  const hundred = await check(ids);

  expect(one.queries).toBeGreaterThan(0);
  expect(hundred.queries).toBe(one.queries);
  expect(one.result).toEqual(new Map([[ids[0], "direct"]]));
  expect(hundred.result).toEqual(new Map(ids.map((id) => [id, "direct"])));
});
