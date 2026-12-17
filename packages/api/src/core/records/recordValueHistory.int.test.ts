import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { Grant } from "@getbroccoli/sdk/security";

import {
  EXAMPLE_REGISTRATION,
  expect,
  ownerWith,
  recordHistory,
  sharedExampleRegistration,
  signedIn,
  SYSTEM,
  test,
} from "#test/support";

import { createRecordHistoryReaderService, type RecordHistoryReaderService } from ".";

test("refuses a plain reader the history of an unshared record until it is shared", async ({
  orm,
  transact,
}) => {
  await transact(created(["unshared"]));
  const { reader, values } = sharedReader(orm, { unshared: "false" });
  const ctx = plainReader(orm);

  await expect(reader.readHistory(ctx, "example", "unshared", {})).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot read this history.",
  });
  values.set("unshared", "true");
  expect((await reader.readHistory(ctx, "example", "unshared", {})).edges).toHaveLength(1);
});

const batchReads: Record<
  string,
  (reader: RecordHistoryReaderService, ctx: Ctx, ids: string[]) => Promise<string[]>
> = {
  readHistories: async (reader, ctx, ids) => [
    ...(await reader.readHistories(ctx, "example", ids, {})).keys(),
  ],
  readCreators: async (reader, ctx, ids) => [
    ...(await reader.readCreators(ctx, "example", ids)).keys(),
  ],
  readRecords: async (reader, ctx, ids) => [
    ...(await reader.readRecords(ctx, "example", ids)).keys(),
  ],
  filterReadable: (reader, ctx, ids) => reader.filterReadable(ctx, "example", ids),
};

test.for(Object.keys(batchReads))(
  "%s hides an unshared record from a plain reader until it is shared",
  async (read, { orm, transact }) => {
    await transact(created(["shared", "unshared"]));
    const { reader, values } = sharedReader(orm, { shared: "true", unshared: "false" });
    const readIds = () => batchReads[read]!(reader, plainReader(orm), ["shared", "unshared"]);

    expect(await readIds()).toEqual(["shared"]);
    values.set("unshared", "true");
    expect((await readIds()).sort()).toEqual(["shared", "unshared"]);
  },
);

test("hides a reference to an unshared record until it is shared", async ({ orm, transact }) => {
  const lines = await transact((tx) =>
    recordHistory.append(SYSTEM, tx, {
      recordType: "other_example",
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [
        {
          recordId: "other-1",
          changes: [{ field: "example", oldValue: null, newValue: "unshared" }],
        },
      ],
    }),
  );
  const values = new Map([["unshared", "false"]]);
  const reader = createRecordHistoryReaderService(orm, {
    example: sharedExampleRegistration(values, new Map([["unshared", "public"]])),
    other_example: { ...EXAMPLE_REGISTRATION, references: { example: "example" } },
  });
  const newHidden = async () =>
    (await reader.hideOutOfScopeReferences(plainReader(orm), lines))[0]?.changes[0]?.newHidden;

  expect(await newHidden()).toBe(true);
  values.set("unshared", "true");
  expect(await newHidden()).toBe(false);
});

test.for([
  { caller: "the owner", reads: true },
  { caller: "the system", reads: true },
  { caller: "a plain reader of every record", reads: false },
])(
  "reads the history of a gone record only for the owner and the system ($caller)",
  async ({ caller, reads }, { orm, transact }) => {
    await transact(created(["gone"]));
    const { reader } = sharedReader(orm, {});
    const ctx =
      { "the owner": ownerWith(orm, [READ_ALL]), "the system": SYSTEM }[caller] ?? plainReader(orm);

    const history = reader.readHistory(ctx, "example", "gone", {});

    if (reads) expect((await history).edges).toHaveLength(1);
    else await expect(history).rejects.toMatchObject({ code: "FORBIDDEN" });
  },
);

test("reads an unshared record's history for the owner", async ({ orm, transact }) => {
  await transact(created(["unshared"]));
  const { reader } = sharedReader(orm, { unshared: "false" });

  const page = await reader.readHistory(ownerWith(orm, [READ_ALL]), "example", "unshared", {});

  expect(page.edges).toHaveLength(1);
});

test("the owner sees a gone record's history in a batch that contains a malformed id", async ({
  orm,
  transact,
}) => {
  const gone = "00000000-0000-4000-8000-000000000001";
  await transact(created([gone]));
  const example = sharedExampleRegistration(new Map(), new Map());
  const reader = createRecordHistoryReaderService(orm, {
    example: { ...example, canonicalId: parseUuid },
  });
  const owner = ownerWith(orm, [READ_ALL]);

  const pages = await reader.readHistories(owner, "example", [gone, "malformed"], {});

  expect([...pages.keys()]).toEqual([gone]);
  expect(pages.get(gone)?.edges).toHaveLength(1);
});

test("a manager cannot read a row from a reassignment that also made it shared", async ({
  orm,
  seed,
}) => {
  const [manager, report, colleague] = await Promise.all([
    seed.employee(),
    seed.employee(),
    seed.employee(),
  ]);
  await seed.manager(report.id, manager.id);
  const ctx = signedIn(orm, {
    employeeId: manager.id,
    grants: [{ ...READ_ALL, scope: "all_reports" }],
  });
  const id = "item";
  const values = new Map([[id, "false"]]);
  const subjects = new Map([[id, report.id]]);
  const example = sharedExampleRegistration(values, subjects);
  const reader = createRecordHistoryReaderService(orm, {
    example: {
      ...example,
      property: {
        ...example.property,
        readRecords: async (ids) => {
          const before = await example.property.readRecords(ids);
          subjects.set(id, colleague.id);
          values.set(id, "true");
          return before;
        },
      },
      loadRecords: () => Promise.reject(new Error("Payload must come from the checked row")),
    },
  });

  expect(await reader.readRecords(ctx, "example", [id])).toEqual(new Map());
});

type Ctx = Parameters<RecordHistoryReaderService["readHistory"]>[0];

const READ_ALL: Grant = {
  key: "example.read.all",
  object: "example",
  actions: ["read"],
  scope: "all",
};

function plainReader(orm: Orm) {
  return signedIn(orm, { employeeId: null, grants: [READ_ALL] });
}

/** A reader of shared example records, each public, with `shared` values a test may change. */
function sharedReader(orm: Orm, shared: Record<string, string>) {
  const values = new Map(Object.entries(shared));
  const subjects = new Map(Object.keys(shared).map((id) => [id, "public"]));
  const reader = createRecordHistoryReaderService(orm, {
    example: sharedExampleRegistration(values, subjects),
  });
  return { reader, values };
}

function created(recordIds: string[]) {
  return (tx: Parameters<typeof recordHistory.append>[1]) =>
    recordHistory.append(SYSTEM, tx, {
      recordType: "example",
      operation: "CREATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: recordIds.map((recordId) => ({ recordId, changes: [] })),
    });
}
