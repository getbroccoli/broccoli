import { ormOf, sql, type Orm } from "@getbroccoli/sdk/db";

import {
  ADMIN,
  EMPLOYEE,
  expect,
  expectBlockedBy,
  labelServices,
  LABEL_TEST_RECORD_TYPE as recordType,
  recordHistory,
  signedIn,
  test,
} from "#test/support";

test("creates a label from a record with the next palette colour and lists it by name", async ({
  orm,
  seed,
}) => {
  const { labels } = labelServices(orm);
  const owner = await seed.owner();
  const { id: recordId } = await seed.employee();
  const editor = signedIn(orm, {
    employeeId: recordId,
    grants: [
      { key: "employee.edit.self", object: "employee", actions: ["read", "update"], scope: "self" },
    ],
  });
  await seed.user({ id: editor.user!.userId, email: editor.user!.email });
  const first = await labels.create(owner, { name: "Zebra" });

  const created = await labels.create(editor, {
    name: "  alpha  ",
    record: { recordType, recordId },
  });

  expect(first.colour).toBe("grey");
  expect(created).toMatchObject({
    name: "alpha",
    colour: "red",
    description: null,
    archived: false,
  });
  expect(await labels.list(editor, {})).toEqual([created, first]);
});

test("refuses a name that matches an archived label in another case", async ({ orm, seed }) => {
  const { labels } = labelServices(orm);
  const owner = await seed.owner();
  const { id } = await labels.create(owner, { name: "Bug" });
  await labels.update(owner, { id, archived: true });

  await expect(labels.create(owner, { name: "bUG" })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "name", message: "A label with this name already exists." }],
  });
});

test("refuses creating a label from a record the caller may only read", async ({ orm, seed }) => {
  const { labels } = labelServices(orm);
  const { id: recordId } = await seed.employee();
  const reader = employeeReadingSelf(orm, recordId);

  await expect(
    labels.create(reader, { name: "Bug", record: { recordType, recordId } }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot change labels on this record.",
  });
});

test("refuses creating a label without a record or MANAGE_LABELS", async ({ orm }) => {
  const { labels } = labelServices(orm);

  await expect(labels.create(EMPLOYEE, { name: "Bug" })).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only admins can do this.",
  });
});

test("refuses the 501st label even if an existing label is archived", async ({ orm, seed }) => {
  const { labels } = labelServices(orm);
  const owner = await seed.owner();
  const { id } = await labels.create(owner, { name: "Label 1", colour: "grey" });
  await labels.update(owner, { id, archived: true });
  for (let number = 2; number <= 500; number++) {
    await labels.create(owner, { name: `Label ${number}`, colour: "grey" });
  }

  await expect(labels.create(owner, { name: "Label 501" })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "You can have up to 500 labels.",
  });
});

test("requires MANAGE_LABELS to update a label's name, colour and description", async ({
  orm,
  seed,
}) => {
  const { labels } = labelServices(orm);
  const owner = await seed.owner();
  await seed.user({ id: ADMIN.user!.userId, email: ADMIN.user!.email });
  const { id } = await labels.create(owner, { name: "Bug" });
  const changes = {
    id,
    name: "Regression",
    colour: "purple",
    description: "Used to work",
  } as const;

  await expect(labels.update(EMPLOYEE, changes)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only admins can do this.",
  });
  const updated = await labels.update(ADMIN, changes);

  expect(updated).toMatchObject(changes);
  expect(await labels.list(EMPLOYEE, {})).toEqual([updated]);
});

test("hides archived labels by default until they are unarchived", async ({ orm, seed }) => {
  const { labels } = labelServices(orm);
  const owner = await seed.owner();
  const created = await labels.create(owner, { name: "Bug" });

  const archived = await labels.update(owner, { id: created.id, archived: true });

  expect(archived.archived).toBe(true);
  expect(await labels.list(EMPLOYEE, {})).toEqual([]);
  expect(await labels.list(EMPLOYEE, { includeArchived: true })).toEqual([archived]);

  await labels.update(owner, { id: created.id, archived: false });

  expect(await labels.list(EMPLOYEE, {})).toEqual([created]);
});

test("replaces a record's labels and adds one history line with names in order", async ({
  orm,
  seed,
  transact,
}) => {
  const { labels, records } = labelServices(orm);
  const owner = await seed.owner();
  const { id: recordId } = await seed.employee();
  const bug = await labels.create(owner, { name: "Bug" });
  const urgent = await labels.create(owner, { name: "Urgent" });
  const backend = await labels.create(owner, { name: "Backend" });
  await transact((tx) => records.setLabels(owner, tx, recordType, recordId, [urgent.id, bug.id]));

  const replaced = await transact((tx) =>
    records.setLabels(owner, tx, recordType, recordId, [bug.id, backend.id]),
  );

  expect(replaced).toEqual([backend, bug]);
  expect((await records.listLabels(owner, recordType, [recordId])).get(recordId)).toEqual(replaced);
  const history = await recordHistory.read(orm, recordType, recordId, {});
  expect(history.edges).toHaveLength(2);
  expect(history.edges[0]?.node.changes).toEqual([
    {
      field: "labels",
      oldValue: JSON.stringify(["Bug", "Urgent"]),
      newValue: JSON.stringify(["Backend", "Bug"]),
    },
  ]);
});

test("a concurrent replacement overwrites the first set and records it as the old value", async ({
  orm,
  seed,
  transact,
}) => {
  const { labels, records } = labelServices(orm);
  const owner = await seed.owner();
  const { id: recordId } = await seed.employee();
  const bug = await labels.create(owner, { name: "Bug" });
  const urgent = await labels.create(owner, { name: "Urgent" });

  let replacement: Promise<unknown> | undefined;
  try {
    await transact(async (tx) => {
      await records.setLabels(owner, tx, recordType, recordId, [bug.id]);
      // Hold the second label so its assignment overlaps the uncommitted first one.
      const { rows } = await ormOf(tx).execute<{ pid: number }>(sql`
        select pg_backend_pid() as pid from labels where id = ${urgent.id} for update
      `);
      replacement = transact((otherTx) =>
        records.trusted(otherTx).setLabels(owner, recordType, recordId, [urgent.id]),
      );
      await Promise.race([expectBlockedBy(orm, rows[0]!.pid), replacement]);
    });
  } finally {
    await replacement;
  }

  const assigned = await records.listLabels(owner, recordType, [recordId]);
  expect.soft(assigned.get(recordId)).toEqual([urgent]);
  const history = await recordHistory.read(orm, recordType, recordId, {});
  expect(history.edges).toHaveLength(2);
  expect(history.edges[0]?.node.changes).toEqual([
    { field: "labels", oldValue: JSON.stringify(["Bug"]), newValue: JSON.stringify(["Urgent"]) },
  ]);
});

test("setting the same labels in another order adds no history line", async ({
  orm,
  seed,
  transact,
}) => {
  const { labels, records } = labelServices(orm);
  const owner = await seed.owner();
  const { id: recordId } = await seed.employee();
  const bug = await labels.create(owner, { name: "Bug" });
  const urgent = await labels.create(owner, { name: "Urgent" });
  await transact((tx) => records.setLabels(owner, tx, recordType, recordId, [bug.id, urgent.id]));
  const before = await recordHistory.read(orm, recordType, recordId, {});

  await transact((tx) => records.setLabels(owner, tx, recordType, recordId, [urgent.id, bug.id]));

  expect(await recordHistory.read(orm, recordType, recordId, {})).toEqual(before);
});

test("refuses unknown and newly added archived labels but keeps an assigned archived label", async ({
  orm,
  seed,
  transact,
}) => {
  const { labels, records } = labelServices(orm);
  const owner = await seed.owner();
  const { id: recordId } = await seed.employee();
  const { id: otherId } = await seed.employee();
  const { id } = await labels.create(owner, { name: "Bug" });
  await transact((tx) => records.setLabels(owner, tx, recordType, recordId, [id]));
  const archived = await labels.update(owner, { id, archived: true });
  const urgent = await labels.create(owner, { name: "Urgent" });

  await expect(
    transact((tx) =>
      records.setLabels(owner, tx, recordType, recordId, ["01900000-0000-7000-8000-000000000001"]),
    ),
  ).rejects.toMatchObject({ code: "INVALID_INPUT", message: "Label not found." });
  await expect(
    transact((tx) => records.setLabels(owner, tx, recordType, otherId, [id])),
  ).rejects.toMatchObject({ code: "INVALID_INPUT", message: "This label is archived." });
  const kept = await transact((tx) =>
    records.setLabels(owner, tx, recordType, recordId, [urgent.id, id]),
  );

  expect(kept).toEqual([archived, urgent]);
  expect((await records.listLabels(owner, recordType, [recordId])).get(recordId)).toEqual(kept);
});

test("refuses reading and changing labels on a type with labels off", async ({
  orm,
  seed,
  transact,
}) => {
  const { records } = labelServices(orm);
  const owner = await seed.owner();
  const { id: recordId } = await seed.employee();

  await expect(
    transact((tx) => records.setLabels(owner, tx, "employee", recordId, [])),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot change labels on this record.",
  });
  await expect(records.listLabels(owner, "employee", [recordId])).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot read these labels.",
  });
});

test("lists labels only for readable records, keyed by canonical id", async ({
  orm,
  seed,
  transact,
}) => {
  const { labels, records } = labelServices(orm);
  const owner = await seed.owner();
  const { id: ownId } = await seed.employee();
  const { id: otherId } = await seed.employee();
  const reader = employeeReadingSelf(orm, ownId);
  const bug = await labels.create(owner, { name: "Bug" });
  await transact(async (tx) => {
    await records.setLabels(owner, tx, recordType, ownId, [bug.id]);
    await records.setLabels(owner, tx, recordType, otherId, [bug.id]);
  });

  const listed = await records.listLabels(reader, recordType, [ownId.toUpperCase(), otherId]);

  expect(listed).toEqual(new Map([[ownId, [bug]]]));
});

test("trusted deletion removes labels only from the selected records without writing history", async ({
  orm,
  seed,
  transact,
}) => {
  const { labels, records } = labelServices(orm);
  const owner = await seed.owner();
  const { id: recordId } = await seed.employee();
  const { id: otherId } = await seed.employee();
  const bug = await labels.create(owner, { name: "Bug" });
  await transact(async (tx) => {
    await records.trusted(tx).setLabels(owner, recordType, recordId, [bug.id]);
    await records.trusted(tx).setLabels(owner, recordType, otherId, [bug.id]);
  });
  const before = await recordHistory.read(orm, recordType, recordId, {});

  await transact((tx) => records.trusted(tx).deleteLabels(recordType, [recordId]));

  const remaining = await records.listLabels(owner, recordType, [recordId, otherId]);
  expect(remaining.get(recordId) ?? []).toEqual([]);
  expect(remaining.get(otherId)).toEqual([bug]);
  expect(await recordHistory.read(orm, recordType, recordId, {})).toEqual(before);
});

function employeeReadingSelf(orm: Orm, employeeId: string) {
  return signedIn(orm, {
    employeeId,
    grants: [{ key: "employee.read.self", object: "employee", actions: ["read"], scope: "self" }],
  });
}
