import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";

import {
  createLogger,
  employeeRecordType,
  expect,
  labelServices,
  LABEL_TEST_RECORD_TYPE as recordType,
  recordHistory,
  recordsHandle,
  securityForWrite,
  signedIn,
  test,
  type TestSeed,
} from "#test/support";

import { createLabelService } from "./app";

test("lets the record's editor assign labels when the type has no editable fields", async ({
  orm,
  seed,
  transact,
}) => {
  const { id: recordId } = await seed.employee();
  const editor = signedIn(orm, { employeeId: recordId, grants: [] });
  await seed.user({ id: editor.user!.userId, email: editor.user!.email });
  const employeeType = employeeRecordType(orm);
  const recordTypes: RecordTypeRegistry = {
    [recordType]: {
      canonicalId: (id) => employeeType.canonicalId(id),
      graphqlType: employeeType.graphqlType,
      loadRecords: (ids) => employeeType.loadRecords(ids),
      labels: true,
      readableIds: async (_ctx, ids) => new Set((await employeeType.loadRecords(ids)).keys()),
      editableIds: (ctx, ids) =>
        Promise.resolve(new Set(ids.filter((id) => id === ctx.user?.employeeId))),
    },
  };
  const records = recordsHandle(orm, recordTypes);
  const labels = createLabelService({
    orm,
    recordTypes,
    logger: createLogger("silent"),
    transact,
    securityForWrite,
  });
  const bug = await labels.create(await seed.owner(), { name: "Bug" });

  await records.setLabels(editor, recordType, recordId, [bug.id]);

  expect(await labels.readRecord(editor, { recordType, recordId })).toEqual({
    labels: [bug],
    canChange: true,
  });
});

test("refuses a read-only agent creating a label from a record its user may edit", async ({
  orm,
  seed,
}) => {
  const { labels } = labelServices(orm);
  const { id: recordId } = await seed.employee();
  const agent = await readOnlyAgent(orm, seed, recordId);

  await expect(
    labels.create(agent, { name: "Bug", record: { recordType, recordId } }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Allow your agent to change things in Broccoli first.",
  });
  expect(await labels.list(agent, { includeArchived: true })).toEqual([]);
});

test("refuses a read-only agent setting labels on a record its user may edit", async ({
  orm,
  seed,
}) => {
  const { labels, records } = labelServices(orm);
  const owner = await seed.owner();
  const { id: recordId } = await seed.employee();
  const agent = await readOnlyAgent(orm, seed, recordId);
  const bug = await labels.create(owner, { name: "Bug" });

  await expect(records.setLabels(agent, recordType, recordId, [bug.id])).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Allow your agent to change things in Broccoli first.",
  });
  expect((await records.listLabels(owner, recordType, [recordId])).get(recordId)).toEqual([]);
  expect((await recordHistory.read(orm, recordType, recordId, {})).edges).toEqual([]);
});

test("refuses keeping an archived label when the caller can update but cannot read the record", async ({
  orm,
  seed,
}) => {
  const { labels, records } = labelServices(orm);
  const owner = await seed.owner();
  const { id: recordId } = await seed.employee();
  const { id } = await labels.create(owner, { name: "Bug" });
  await records.setLabels(owner, recordType, recordId, [id]);
  await labels.update(owner, { id, archived: true });
  const editor = signedIn(orm, {
    employeeId: recordId,
    grants: [
      { key: "employee.update.self", object: "employee", actions: ["update"], scope: "self" },
    ],
  });

  await expect(records.setLabels(editor, recordType, recordId, [id])).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot change labels on this record.",
  });
});

async function readOnlyAgent(orm: Orm, seed: TestSeed, employeeId: string) {
  const agent = signedIn(orm, {
    employeeId,
    grants: [
      { key: "employee.edit.self", object: "employee", actions: ["read", "update"], scope: "self" },
    ],
    agentConnection: { id: "connection-1", scopes: ["broccoli:read"] },
  });
  await seed.user({ id: agent.user!.userId, email: agent.user!.email });
  return agent;
}
