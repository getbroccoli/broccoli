import { ApplicationError, parseUuid } from "@getbroccoli/sdk";
import type { PortRecord, RecordPort } from "@getbroccoli/sdk/records";
import { queryCounter } from "@getbroccoli/sdk/testing";

import {
  EXAMPLE_REGISTRATION,
  expect,
  OWNER,
  recordsHandle,
  signedIn,
  test,
  testTransactor,
} from "#test/support";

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

test("returns no descriptions for a record type without a port", async ({ orm }) => {
  const records = recordsHandle(orm, { example: EXAMPLE_REGISTRATION });

  expect((await records.describe(OWNER, "example", ["example-1"])).size).toBe(0);
});

test("describes a checked record without a hook", async ({ orm, seed }) => {
  const megan = await seed.employee({ firstName: "Megan", lastName: "Fox" });
  const hiddenPersonId = "40dcc262-b9ae-4a2d-b148-53dcadcf7732";
  const record = {
    id: megan.id,
    title: "Megan's *literal* claim",
    values: {
      date: "2026-12-10",
      priority: "high",
      claimant: megan.id,
      reviewer: hiddenPersonId,
      privateNote: "private expense details",
    },
  };
  const port = descriptionPort([record]);
  if (!("permissions" in EXAMPLE_REGISTRATION)) throw new Error("Expected a scoped record type");
  const records = recordsHandle(orm, {
    example: {
      ...EXAMPLE_REGISTRATION,
      canonicalId: parseUuid,
      port: {
        ...port,
        fields: [
          ...port.fields,
          { name: "date", label: "Date", kind: "date" },
          {
            name: "priority",
            label: "Priority",
            kind: "choice",
            options: [{ id: "high", label: "High" }],
          },
          { name: "claimant", label: "Claimant", kind: "person" },
          { name: "reviewer", label: "Reviewer", kind: "person" },
        ],
      },
    },
  });

  const md = (await records.describe(OWNER, "example", [record.id])).get(record.id);

  expect(md).toContain("10 Dec 2026");
  expect(md).toContain("High");
  expect(md).toContain("Megan Fox");
  expect(md).toContain("\\*literal\\*");
  expect(md).not.toContain(hiddenPersonId);
  expect(md).not.toContain("private expense details");
});

test("describes a date-time field's exact London time", async ({ orm }) => {
  const id = "a0000000-0000-4000-8000-000000000001";
  const port = descriptionPort([
    { id, title: "Claim", values: { createdAt: "2026-07-15T13:32:00.000Z" } },
  ]);
  if (!("permissions" in EXAMPLE_REGISTRATION)) throw new Error("Expected a scoped record type");
  const records = recordsHandle(orm, {
    example: {
      ...EXAMPLE_REGISTRATION,
      canonicalId: parseUuid,
      port: {
        ...port,
        fields: [
          ...port.fields,
          { name: "createdAt", label: "Created", kind: "datetime", sortable: true },
        ],
      },
    },
  });

  const md = (await records.describe(OWNER, "example", [id])).get(id);

  expect(md).toContain("15 Jul 2026, 14\\:32");
});

test("keeps the readable details when a linked record refuses the read", async ({ orm }) => {
  const record = { id: "claim", title: "Travel", values: { cost: 25, project: "private" } };
  const port = descriptionPort([record]);
  if (!("permissions" in EXAMPLE_REGISTRATION)) throw new Error("Expected a scoped record type");
  const records = recordsHandle(orm, {
    example: {
      ...EXAMPLE_REGISTRATION,
      port: {
        ...port,
        fields: [
          ...port.fields,
          { name: "cost", label: "Cost", kind: "number" },
          { name: "project", label: "Project", kind: "link", to: "other_example" },
        ],
      },
    },
    other_example: {
      ...EXAMPLE_REGISTRATION,
      port: {
        ...descriptionPort([]),
        read: () => Promise.reject(new ApplicationError("FORBIDDEN", "Cannot read projects.")),
      },
    },
  });

  expect((await records.describe(OWNER, "example", [record.id])).get(record.id)).toBe(
    "**Travel**\n\n- Cost: 25",
  );
});

test("describes only the canonical records the viewer read", async ({ orm }) => {
  const canonicalId = "a0000000-0000-4000-8000-000000000001";
  const omittedId = "a0000000-0000-4000-8000-000000000002";
  const missingId = "a0000000-0000-4000-8000-000000000003";
  let hookIds: readonly string[] = [];
  const port = {
    ...descriptionPort([
      { id: canonicalId, title: "Claim", values: {} },
      { id: omittedId, title: "Fallback title", values: {} },
    ]),
    describe: (_viewer: Parameters<RecordPort["read"]>[0], ids: readonly string[]) => {
      hookIds = ids;
      return Promise.resolve(
        new Map([
          [canonicalId, "x".repeat(2_001)],
          [missingId, "Foreign description"],
        ]),
      );
    },
  };
  if (!("permissions" in EXAMPLE_REGISTRATION)) throw new Error("Expected a scoped record type");
  const records = recordsHandle(orm, {
    example: { ...EXAMPLE_REGISTRATION, canonicalId: parseUuid, port },
  });

  const result = await records.describe(OWNER, "example", [
    canonicalId.toUpperCase(),
    canonicalId,
    missingId,
    "not-a-uuid",
    omittedId,
  ]);

  expect(hookIds).toEqual([canonicalId, omittedId]);
  expect([...result.keys()]).toEqual([canonicalId, omittedId]);
  expect(result.get(canonicalId)).toBe("x".repeat(2_000));
  expect(result.get(omittedId)).toContain("Fallback title");
});

test("ignores a port row whose id differs from its checked key", async ({ orm }) => {
  const requested = "a0000000-0000-4000-8000-000000000001";
  const other = "a0000000-0000-4000-8000-000000000002";
  let hookIds: readonly string[] = [];
  const port: RecordPort = {
    ...descriptionPort([]),
    read: () => Promise.resolve(new Map([[requested, { id: other, title: "Other", values: {} }]])),
    describe: (_viewer, ids) => {
      hookIds = ids;
      return Promise.resolve(new Map());
    },
  };
  if (!("permissions" in EXAMPLE_REGISTRATION)) throw new Error("Expected a scoped record type");
  const records = recordsHandle(orm, {
    example: { ...EXAMPLE_REGISTRATION, canonicalId: parseUuid, port },
  });

  const descriptions = await records.describe(OWNER, "example", [requested, other]);

  expect({ hookIds, descriptions }).toEqual({ hookIds: [], descriptions: new Map() });
});

test("bounds a fallback description without splitting a Markdown escape", async ({ orm }) => {
  const id = "a0000000-0000-4000-8000-000000000001";
  const port = descriptionPort([{ id, title: "Item", values: { notes: "*".repeat(10_000) } }]);
  if (!("permissions" in EXAMPLE_REGISTRATION)) throw new Error("Expected a scoped record type");
  const records = recordsHandle(orm, {
    example: {
      ...EXAMPLE_REGISTRATION,
      canonicalId: parseUuid,
      port: { ...port, fields: [...port.fields, { name: "notes", label: "Notes", kind: "text" }] },
    },
  });

  const description = (await records.describe(OWNER, "example", [id])).get(id);

  expect(description).toMatch(/^\*\*Item\*\*\n\n- Notes: (?:\\\*)+(?:…|\.\.\.)?$/);
  expect(description!.length).toBeLessThanOrEqual(2_000);
});

function descriptionPort(records: readonly PortRecord[]): RecordPort {
  return {
    label: "Claim",
    labelPlural: "Claims",
    title: "title",
    fields: [{ name: "title", label: "Title", kind: "text" }],
    list: () => {
      throw new Error("Descriptions read records by id");
    },
    read: (_viewer, ids) =>
      Promise.resolve(new Map(records.filter(({ id }) => ids.includes(id)).map((r) => [r.id, r]))),
  };
}
