import { ormOf, sql, type Orm } from "@getbroccoli/sdk/db";
import type { RecordCountArgs, RecordTypeRegistration } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  EMPLOYEE,
  expect,
  expectBlockedBy,
  fleet,
  labelServices,
  LABEL_TEST_RECORD_TYPE as recordType,
  recordHistory,
  signedIn,
  SYSTEM,
  test,
  withLabels,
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

test("replaces a record's labels and adds one change per label added or removed", async ({
  orm,
  seed,
}) => {
  const { labels, records } = labelServices(orm);
  const owner = await seed.owner();
  const { id: recordId } = await seed.employee();
  const bug = await labels.create(owner, { name: "Bug" });
  const urgent = await labels.create(owner, { name: "Urgent" });
  const backend = await labels.create(owner, { name: "Backend" });
  await records.setLabels(owner, recordType, recordId, [urgent.id, bug.id]);

  const replaced = await records.setLabels(owner, recordType, recordId, [bug.id, backend.id]);

  expect(replaced).toEqual([backend, bug]);
  expect((await records.listLabels(owner, recordType, [recordId])).get(recordId)).toEqual(replaced);
  const history = await recordHistory.read(orm, recordType, recordId, {});
  expect(history.edges).toHaveLength(2);
  expect(history.edges[0]?.node.changes).toEqual([
    { field: "labels", oldValue: null, newValue: "Backend" },
    { field: "labels", oldValue: "Urgent", newValue: null },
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
      await records.trusted(tx).setLabels(owner, recordType, recordId, [bug.id]);
      // Hold the second label so its assignment overlaps the uncommitted first one.
      const { rows } = await ormOf(tx).execute<{ pid: number }>(sql`
        select pg_backend_pid() as pid from labels where id = ${urgent.id} for update
      `);
      replacement = records.setLabels(owner, recordType, recordId, [urgent.id]);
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
    { field: "labels", oldValue: null, newValue: "Urgent" },
    { field: "labels", oldValue: "Bug", newValue: null },
  ]);
});

test("setting the same labels in another order adds no history line", async ({ orm, seed }) => {
  const { labels, records } = labelServices(orm);
  const owner = await seed.owner();
  const { id: recordId } = await seed.employee();
  const bug = await labels.create(owner, { name: "Bug" });
  const urgent = await labels.create(owner, { name: "Urgent" });
  await records.setLabels(owner, recordType, recordId, [bug.id, urgent.id]);
  const before = await recordHistory.read(orm, recordType, recordId, {});

  await records.setLabels(owner, recordType, recordId, [urgent.id, bug.id]);

  expect(await recordHistory.read(orm, recordType, recordId, {})).toEqual(before);
});

test("refuses unknown and newly added archived labels but keeps an assigned archived label", async ({
  orm,
  seed,
}) => {
  const { labels, records } = labelServices(orm);
  const owner = await seed.owner();
  const { id: recordId } = await seed.employee();
  const { id: otherId } = await seed.employee();
  const { id } = await labels.create(owner, { name: "Bug" });
  await records.setLabels(owner, recordType, recordId, [id]);
  const archived = await labels.update(owner, { id, archived: true });
  const urgent = await labels.create(owner, { name: "Urgent" });

  await expect(
    records.setLabels(owner, recordType, recordId, ["01900000-0000-7000-8000-000000000001"]),
  ).rejects.toMatchObject({ code: "INVALID_INPUT", message: "Label not found." });
  await expect(records.setLabels(owner, recordType, otherId, [id])).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "This label is archived.",
  });
  const kept = await records.setLabels(owner, recordType, recordId, [urgent.id, id]);

  expect(kept).toEqual([archived, urgent]);
  expect((await records.listLabels(owner, recordType, [recordId])).get(recordId)).toEqual(kept);
});

test("refuses reading and changing labels on a type with labels off", async ({ orm, seed }) => {
  const { records } = labelServices(orm);
  const owner = await seed.owner();
  const { id: recordId } = await seed.employee();

  await expect(records.setLabels(owner, "employee", recordId, [])).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot change labels on this record.",
  });
  await expect(records.listLabels(owner, "employee", [recordId])).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot read these labels.",
  });
});

test("lists labels only for readable records, keyed by canonical id", async ({ orm, seed }) => {
  const { labels, records } = labelServices(orm);
  const owner = await seed.owner();
  const { id: ownId } = await seed.employee();
  const { id: otherId } = await seed.employee();
  const reader = employeeReadingSelf(orm, ownId);
  const bug = await labels.create(owner, { name: "Bug" });
  await records.setLabels(owner, recordType, ownId, [bug.id]);
  await records.setLabels(owner, recordType, otherId, [bug.id]);

  const listed = await records.listLabels(reader, recordType, [ownId.toUpperCase(), otherId]);

  expect(listed).toEqual(new Map([[ownId, [bug]]]));
});

test("reads the labels set earlier in the same transaction", async ({ orm, seed, transact }) => {
  const { labels, records } = labelServices(orm);
  const owner = await seed.owner();
  const { id } = await seed.employee();
  const bug = await labels.create(owner, { name: "Bug" });
  const { registration } = labelCountPort();
  const read = () => Promise.resolve(new Map([[id, { id, title: "Sam", values: {} }]]));
  const type = { ...registration, port: { ...registration.port, read } };
  const { port } = withLabels({ [recordType]: type }, orm)[recordType]!;

  const found = await transact(async (tx) => {
    await records.trusted(tx).setLabels(owner, recordType, id, [bug.id]);
    return port!.read(owner, [id], tx);
  });

  expect(found.get(id)?.values.labels).toEqual([bug.id]);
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

test("moves label conditions into count args as it does for list", async ({ orm }) => {
  const { registration, countCalls } = labelCountPort();
  const port = withLabels({ example: registration }, orm).example!.port!;
  const status = { field: "status", equals: "planned" };
  const labelsIn = (ids: string[]) => ({ field: "labels", in: ids });
  const check = async (filter: CountFilter, expected: CountLabels) => {
    await port.count!(SYSTEM, { filter, titleContains: "Bug" });
    const counted = countCalls.at(-1)!;
    expect(counted.filter).toEqual(filter.filter(({ field }) => field !== "labels"));
    expect(counted.titleContains).toBe("Bug");
    expect(counted.labels).toMatchObject(expected);
  };

  await check([status, labelsIn(["l1", "l2"])], { recordType, anyOf: ["l1", "l2"] });
  await check([{ field: "labels", isEmpty: true }], { recordType, none: true });
  const alsoAnyOf: CountLabels = { recordType, anyOf: ["l1"], alsoAnyOf: [["l2"]] };
  await check([labelsIn(["l1"]), labelsIn(["l2"])], alsoAnyOf);
});

test("does not add count to a port without one", ({ orm }) => {
  const { registration } = labelCountPort({ count: false });
  expect(withLabels({ example: registration }, orm).example!.port).not.toHaveProperty("count");
});

function employeeReadingSelf(orm: Orm, employeeId: string) {
  return signedIn(orm, {
    employeeId,
    grants: [{ key: "employee.read.self", object: "employee", actions: ["read"], scope: "self" }],
  });
}

function labelCountPort({ count = true } = {}) {
  const countCalls: RecordCountArgs[] = [];
  const base = fleet().recordTypes!["acme.fleet.Job"]!;
  if (!("permissions" in base)) throw new Error("Expected a scoped job type");
  const registration = {
    ...base,
    labels: true,
    port: {
      ...base.port!,
      ...(count && {
        count: (_ctx: SecurityContext, args: RecordCountArgs) => (
          countCalls.push(args),
          Promise.resolve(3)
        ),
      }),
    },
  } satisfies RecordTypeRegistration;
  return { registration, countCalls };
}

type CountFilter = NonNullable<RecordCountArgs["filter"]>;
type CountLabels = NonNullable<RecordCountArgs["labels"]>;
