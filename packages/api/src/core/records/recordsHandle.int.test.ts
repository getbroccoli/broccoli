import { EXAMPLE_RECORD, expect, OWNER, recordHistory, recordsHandle, test } from "#test/support";

test("rolling back a trusted purge restores the record type's history", async ({
  orm,
  transact,
}) => {
  const lines = await transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: "example",
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [EXAMPLE_RECORD, EXAMPLE_RECORD],
    }),
  );
  const records = recordsHandle(orm);
  const rollback = new Error("Roll back");

  await expect(
    transact(async (tx) => {
      expect(await records.trusted(tx).purgeHistory("example")).toBe(2);
      expect((await recordHistory.read(tx, "example", EXAMPLE_RECORD.recordId, {})).edges).toEqual(
        [],
      );
      throw rollback;
    }),
  ).rejects.toBe(rollback);

  const history = await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {});
  expect(history.edges.map(({ node }) => node)).toEqual(lines.toReversed());
});
