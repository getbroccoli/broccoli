import {
  EXAMPLE_RECORD,
  EXAMPLE_REGISTRATION,
  expect,
  OWNER,
  recordHistory,
  SYSTEM,
  test,
} from "#test/support";

import { createRecordHistoryReaderService } from ".";

test("reads only lines that change one of the listed fields", async ({ orm, transact }) => {
  const lines = await transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: "example",
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [["firstName"], ["firstName", "terms"], ["workingWeek"], ["termsExtra"]].map(
        (fields) => ({
          recordId: EXAMPLE_RECORD.recordId,
          changes: fields.map((field) => ({ field, oldValue: null, newValue: "Changed" })),
        }),
      ),
    }),
  );
  const reader = createRecordHistoryReaderService(orm, { example: EXAMPLE_REGISTRATION });

  const page = await reader.readHistory(SYSTEM, "example", EXAMPLE_RECORD.recordId, {
    changingAnyOf: ["terms", "workingWeek"],
  });

  expect(page.edges.map(({ node }) => node)).toEqual([lines[2], lines[1]]);
});

test("matches every field under a name ending in *", async ({ orm, transact }) => {
  const lines = await transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: "example",
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: ["leave.annual", "leave.sickness", "leave", "leaveExtra.annual"].map((field) => ({
        recordId: EXAMPLE_RECORD.recordId,
        changes: [{ field, oldValue: null, newValue: "Changed" }],
      })),
    }),
  );
  const reader = createRecordHistoryReaderService(orm, { example: EXAMPLE_REGISTRATION });

  const page = await reader.readHistory(SYSTEM, "example", EXAMPLE_RECORD.recordId, {
    changingAnyOf: ["leave.*"],
  });

  expect(page.edges.map(({ node }) => node)).toEqual([lines[1], lines[0]]);
});

test("reads only lines that change none of the listed fields", async ({ orm, transact }) => {
  const lines = await transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: "example",
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [
        ["firstName", "startDate"],
        ["firstName", "terms"],
        ["leave.annual"],
        ["leave"],
      ].map((fields) => ({
        recordId: EXAMPLE_RECORD.recordId,
        changes: fields.map((field) => ({ field, oldValue: null, newValue: "Changed" })),
      })),
    }),
  );
  const reader = createRecordHistoryReaderService(orm, { example: EXAMPLE_REGISTRATION });

  const page = await reader.readHistory(SYSTEM, "example", EXAMPLE_RECORD.recordId, {
    changingNoneOf: ["terms", "leave.*"],
  });

  expect(page.edges.map(({ node }) => node)).toEqual([lines[3], lines[0]]);
});

test("pages through the kept lines only", async ({ orm, transact }) => {
  const lines = await transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: "example",
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: ["firstName", "terms", "startDate", "terms", "firstName"].map((field) => ({
        recordId: EXAMPLE_RECORD.recordId,
        changes: [{ field, oldValue: null, newValue: "Changed" }],
      })),
    }),
  );
  const reader = createRecordHistoryReaderService(orm, { example: EXAMPLE_REGISTRATION });

  const first = await reader.readHistory(SYSTEM, "example", EXAMPLE_RECORD.recordId, {
    first: 1,
    changingAnyOf: ["terms"],
  });
  const second = await reader.readHistory(SYSTEM, "example", EXAMPLE_RECORD.recordId, {
    first: 1,
    after: first.pageInfo.endCursor,
    changingAnyOf: ["terms"],
  });

  expect(first.edges.map(({ node }) => node)).toEqual([lines[3]]);
  expect(first.pageInfo.hasNextPage).toBe(true);
  expect(second.edges.map(({ node }) => node)).toEqual([lines[1]]);
  expect(second.pageInfo.hasNextPage).toBe(false);
});

test.for(["single", "batch"] as const)(
  "fills each %s history page after omitting hidden changes",
  async (read, { orm, transact }) => {
    const { recordId } = EXAMPLE_RECORD;
    const lines = await transact((tx) =>
      recordHistory.append(OWNER, tx, {
        recordType: "example",
        operation: "UPDATED",
        cause: { kind: "EDITED_DIRECTLY" },
        records: [
          "endDate",
          "title",
          "endDate",
          "title",
          "title",
          "endDate",
          "title",
          "endDate",
        ].map((field) => ({
          recordId,
          changes: [{ field, oldValue: null, newValue: "Changed" }],
        })),
      }),
    );
    const reader = createRecordHistoryReaderService(orm, {
      example: {
        ...EXAMPLE_REGISTRATION,
        omitsHiddenChangesOf: ["endDate"],
        hiddenFields: () => Promise.resolve(new Map([[recordId, new Set(["endDate"])]])),
      },
    });
    const page = async (after: string | null) => {
      const args = { first: 2, after };
      if (read === "single") return reader.readHistory(SYSTEM, "example", recordId, args);
      const pages = await reader.readHistories(SYSTEM, "example", [recordId, "another"], args);
      return pages.get(recordId)!;
    };

    const first = await page(null);
    const second = await page(first.pageInfo.endCursor);

    expect(first.edges.map(({ node }) => node.id)).toEqual([lines[6]!.id, lines[4]!.id]);
    expect(first.pageInfo.hasNextPage).toBe(true);
    expect(second.edges.map(({ node }) => node.id)).toEqual([lines[3]!.id, lines[1]!.id]);
    expect(second.pageInfo.hasNextPage).toBe(false);
  },
);
