import type { Grant } from "@getbroccoli/sdk/security";
import type { Orm } from "@getbroccoli/sdk/db";

import {
  EXAMPLE_RECORD,
  EXAMPLE_REGISTRATION,
  READABLE_EXAMPLE_REGISTRATION,
  expect,
  OWNER,
  SYSTEM,
  signedIn,
  test,
  recordHistory,
} from "#test/support";

import { createRecordHistoryReaderService } from ".";

test.for(["single", "batch"] as const)(
  "rechecks access before returning %s history",
  async (read, { orm, transact }) => {
    const { recordId } = EXAMPLE_RECORD;
    const kept = "still-readable";
    await transact((tx) =>
      recordHistory.append(OWNER, tx, {
        recordType: "example",
        operation: "CREATED",
        cause: { kind: "EDITED_DIRECTLY" },
        records: [EXAMPLE_RECORD, { ...EXAMPLE_RECORD, recordId: kept }],
      }),
    );
    const reader = readerAfterReassignment(orm, kept);
    if (read === "single") {
      await expect(reader.readHistory(OWNER, "example", recordId, {})).rejects.toMatchObject({
        code: "FORBIDDEN",
        message: "You cannot read this history.",
      });
    } else {
      const pages = await reader.readHistories(OWNER, "example", [recordId, kept], {});
      expect([...pages.keys()]).toEqual([kept]);
      expect(pages.get(kept)?.edges).toHaveLength(1);
    }
  },
);

test.for(["single", "batch"] as const)(
  "reads %s history without rechecking the subject for an all-records grant",
  async (read, { orm, seed, transact }) => {
    const { id } = await seed.employee();
    const ctx = signedIn(orm, { employeeId: id, grants: [{ ...READ_SELF, scope: "all" }] });
    let subjectReads = 0;
    const reader = createRecordHistoryReaderService(orm, {
      example: {
        ...EXAMPLE_REGISTRATION,
        subjectsOf: () => {
          subjectReads++;
          return Promise.resolve(new Map([[EXAMPLE_RECORD.recordId, id]]));
        },
      },
    });
    await transact((tx) =>
      recordHistory.append(OWNER, tx, {
        recordType: "example",
        operation: "CREATED",
        cause: { kind: "EDITED_DIRECTLY" },
        records: [EXAMPLE_RECORD],
      }),
    );
    const page =
      read === "single"
        ? await reader.readHistory(ctx, "example", EXAMPLE_RECORD.recordId, {})
        : (await reader.readHistories(ctx, "example", [EXAMPLE_RECORD.recordId], {})).get(
            EXAMPLE_RECORD.recordId,
          );
    expect(page?.edges).toHaveLength(1);
    expect(subjectReads).toBeLessThanOrEqual(1);
  },
);

test("reads history when the record's subject is in scope", async ({ orm, seed, transact }) => {
  const employee = await seed.employee();
  const ctx = signedIn(orm, {
    employeeId: employee.id,
    grants: [READ_SELF],
  });
  const lines = await transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: "example",
      operation: "CREATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [EXAMPLE_RECORD],
    }),
  );
  const reader = createRecordHistoryReaderService(orm, {
    example: {
      ...EXAMPLE_REGISTRATION,
      subjectsOf: () => Promise.resolve(new Map([[EXAMPLE_RECORD.recordId, employee.id]])),
    },
  });

  const page = await reader.readHistory(ctx, "example", EXAMPLE_RECORD.recordId, {});

  expect(page.edges.map(({ node }) => node)).toEqual(lines);
});

test("reads history when the record type's own rule allows its canonical id", async ({
  orm,
  transact,
}) => {
  const lines = await transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: "example",
      operation: "CREATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [EXAMPLE_RECORD],
    }),
  );
  const reader = createRecordHistoryReaderService(orm, { example: READABLE_EXAMPLE_REGISTRATION });

  const page = await reader.readHistory(
    OWNER,
    "example",
    EXAMPLE_RECORD.recordId.toUpperCase(),
    {},
  );

  expect(page.edges.map(({ node }) => node)).toEqual(lines);
});

test("refuses history when the record type's own rule excludes the id", async ({
  orm,
  transact,
}) => {
  await transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: "example",
      operation: "CREATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [{ ...EXAMPLE_RECORD, recordId: "example-2" }],
    }),
  );
  const reader = createRecordHistoryReaderService(orm, { example: READABLE_EXAMPLE_REGISTRATION });

  await expect(reader.readHistory(OWNER, "example", "example-2", {})).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot read this history.",
  });
});

test("reads a deleted record's history only with read on all", async ({ orm, seed, transact }) => {
  const employee = await seed.employee();
  const narrow = signedIn(orm, {
    employeeId: employee.id,
    grants: [READ_SELF],
  });
  const broad = signedIn(orm, {
    employeeId: employee.id,
    grants: [{ ...READ_SELF, scope: "all" }],
  });
  const lines = await transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: "example",
      operation: "DELETED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [EXAMPLE_RECORD],
    }),
  );
  const reader = createRecordHistoryReaderService(orm, { example: EXAMPLE_REGISTRATION });

  await expect(
    reader.readHistory(narrow, "example", EXAMPLE_RECORD.recordId, {}),
  ).rejects.toMatchObject({ code: "FORBIDDEN", message: "You are not allowed to do this." });
  const page = await reader.readHistory(broad, "example", EXAMPLE_RECORD.recordId, {});

  expect(page.edges.map(({ node }) => node)).toEqual(lines);
});

test("reads history through the record type's canonical id", async ({ orm, transact }) => {
  const lines = await transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: "example",
      operation: "CREATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [EXAMPLE_RECORD],
    }),
  );
  const reader = createRecordHistoryReaderService(orm, { example: EXAMPLE_REGISTRATION });

  const page = await reader.readHistory(
    SYSTEM,
    "example",
    EXAMPLE_RECORD.recordId.toUpperCase(),
    {},
  );

  expect(page.edges.map(({ node }) => node)).toEqual(lines);
});

test("returns an empty page when the record type cannot canonicalise the id", async ({
  orm,
  transact,
}) => {
  await transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: "example",
      operation: "CREATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [EXAMPLE_RECORD],
    }),
  );
  const reader = createRecordHistoryReaderService(orm, {
    example: { ...EXAMPLE_REGISTRATION, canonicalId: () => null },
  });

  const page = await reader.readHistory(SYSTEM, "example", EXAMPLE_RECORD.recordId, {});

  expect(page).toEqual({ edges: [], pageInfo: { hasNextPage: false, endCursor: null } });
});

const READ_SELF: Grant = {
  key: "example.read.self",
  object: "example",
  actions: ["read"],
  scope: "self",
};

function readerAfterReassignment(orm: Orm, kept: string) {
  let first = true;
  return createRecordHistoryReaderService(orm, {
    example: {
      ...READABLE_EXAMPLE_REGISTRATION,
      readableIds: (_, ids) => {
        const visible = first ? ids : ids.filter((id) => id === kept);
        first = false;
        return Promise.resolve(new Set(visible));
      },
    },
  });
}
