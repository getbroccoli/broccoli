import {
  EXAMPLE_RECORD,
  expect,
  OWNER,
  READABLE_EXAMPLE_REGISTRATION,
  recordHistory,
  recordsHandle,
  SYSTEM,
  test,
} from "#test/support";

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

test("keeps an owned module cause key when a record's History is read", async ({
  orm,
  transact,
}) => {
  const records = recordsHandle(orm, { example: READABLE_EXAMPLE_REGISTRATION });
  await transact((tx) =>
    records.trusted(tx).appendHistory(OWNER, {
      recordType: "example",
      operation: "UPDATED",
      cause: { kind: "acme.example.submitted" },
      records: [EXAMPLE_RECORD],
    }),
  );

  const history = await records.readHistory(OWNER, "example", EXAMPLE_RECORD.recordId, {});

  expect(history.edges[0]?.node.cause).toEqual({ kind: "acme.example.submitted", ref: null });
});

test("names the employee behind a signed-in person as the author's employee", async ({
  orm,
  seed,
  transact,
}) => {
  const owner = await seed.owner();
  const ownerEmployee = await seed.employee({ userId: owner.user!.userId });
  await transact((tx) =>
    recordHistory.append(owner, tx, {
      recordType: "example",
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [EXAMPLE_RECORD],
    }),
  );
  const records = recordsHandle(orm, { example: READABLE_EXAMPLE_REGISTRATION });

  const history = await records.readHistory(owner, "example", EXAMPLE_RECORD.recordId, {});

  expect(history.edges[0]?.node.author).toEqual({
    kind: "SIGNED_IN_USER",
    id: owner.user!.userId,
    employeeId: ownerEmployee.id,
  });
});

test("gives a change Broccoli made itself no employee", async ({ orm, transact }) => {
  await transact((tx) =>
    recordHistory.append(SYSTEM, tx, {
      recordType: "example",
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [EXAMPLE_RECORD],
    }),
  );
  const records = recordsHandle(orm, { example: READABLE_EXAMPLE_REGISTRATION });

  const history = await records.readHistory(OWNER, "example", EXAMPLE_RECORD.recordId, {});

  expect(history.edges[0]?.node.author).toEqual({
    kind: "BROCCOLI_ITSELF",
    id: null,
    employeeId: null,
  });
});
