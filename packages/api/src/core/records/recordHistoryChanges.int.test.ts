import type { Transact } from "@getbroccoli/sdk/db";
import type { RecordOperation, RecordType } from "@getbroccoli/sdk/records";

import { EXAMPLE_RECORD, expect, OWNER, recordHistory, test } from "#test/support";

test("counts each record once by its first and last line after the cutoff", async ({
  orm,
  transact,
}) => {
  await write(transact, "CREATED", "edited");
  await write(transact, "CREATED", "deleted");
  const cutoff = await recordHistory.readWatermark(orm);
  await write(transact, "UPDATED", "edited");
  await write(transact, "UPDATED", "edited");
  await write(transact, "CREATED", "added");
  await write(transact, "UPDATED", "added");
  await write(transact, "CREATED", "short-lived");
  await write(transact, "DELETED", "short-lived");
  await write(transact, "UPDATED", "deleted");
  await write(transact, "DELETED", "deleted");

  const { changes } = await recordHistory.readChangesSince(orm, cutoff);

  expect(changes).toEqual([
    { recordType: "example", created: 1, updated: 1, deleted: 1, createdThenDeleted: 1 },
  ]);
});

test("groups the changes by record type", async ({ orm, transact }) => {
  const cutoff = await recordHistory.readWatermark(orm);
  await write(transact, "CREATED", "first", "time_off");
  await write(transact, "UPDATED", "second", "employee");

  const { changes } = await recordHistory.readChangesSince(orm, cutoff);

  expect(changes).toEqual([
    { recordType: "employee", created: 0, updated: 1, deleted: 0, createdThenDeleted: 0 },
    { recordType: "time_off", created: 1, updated: 0, deleted: 0, createdThenDeleted: 0 },
  ]);
});

test("finds no changes when nothing was recorded after the cutoff", async ({ orm, transact }) => {
  await write(transact, "CREATED", "before");
  const cutoff = await recordHistory.readWatermark(orm);

  expect(await recordHistory.readChangesSince(orm, cutoff)).toEqual({
    watermark: cutoff,
    changes: [],
  });
});

test("reads an empty history's watermark as zero", async ({ orm }) => {
  expect(await recordHistory.readWatermark(orm)).toBe(0n);
});

test("leaves the changes unknown without a cutoff", async ({ orm, transact }) => {
  await write(transact, "CREATED", "unknown");

  expect(await recordHistory.readChangesSince(orm, null)).toEqual({
    watermark: await recordHistory.readWatermark(orm),
    changes: null,
  });
});

test("moves the watermark for another edit that keeps the counts equal", async ({
  orm,
  transact,
}) => {
  const cutoff = await recordHistory.readWatermark(orm);
  await write(transact, "UPDATED", "edited");
  const before = await recordHistory.readChangesSince(orm, cutoff);

  await write(transact, "UPDATED", "edited");
  const after = await recordHistory.readChangesSince(orm, cutoff);

  expect(after.changes).toEqual(before.changes);
  expect(after.watermark).toBeGreaterThan(before.watermark);
});

function write(
  transact: Transact,
  operation: RecordOperation,
  recordId: string,
  recordType = "example",
) {
  return transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: recordType as RecordType,
      operation,
      cause: { kind: "EDITED_DIRECTLY" },
      records: [{ ...EXAMPLE_RECORD, recordId }],
    }),
  );
}
