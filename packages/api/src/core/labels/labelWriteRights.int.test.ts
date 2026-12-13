import type { Orm } from "@getbroccoli/sdk/db";

import {
  expect,
  labelServices,
  LABEL_TEST_RECORD_TYPE as recordType,
  recordHistory,
  signedIn,
  test,
  type TestSeed,
} from "#test/support";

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
  transact,
}) => {
  const { labels, records } = labelServices(orm);
  const owner = await seed.owner();
  const { id: recordId } = await seed.employee();
  const agent = await readOnlyAgent(orm, seed, recordId);
  const bug = await labels.create(owner, { name: "Bug" });

  await expect(
    transact((tx) => records.setLabels(agent, tx, recordType, recordId, [bug.id])),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Allow your agent to change things in Broccoli first.",
  });
  expect((await records.listLabels(owner, recordType, [recordId])).get(recordId)).toEqual([]);
  expect((await recordHistory.read(orm, recordType, recordId, {})).edges).toEqual([]);
});

test("refuses keeping an archived label when the caller can update but cannot read the record", async ({
  orm,
  seed,
  transact,
}) => {
  const { labels, records } = labelServices(orm);
  const owner = await seed.owner();
  const { id: recordId } = await seed.employee();
  const { id } = await labels.create(owner, { name: "Bug" });
  await transact((tx) => records.setLabels(owner, tx, recordType, recordId, [id]));
  await labels.update(owner, { id, archived: true });
  const editor = signedIn(orm, {
    employeeId: recordId,
    grants: [
      { key: "employee.update.self", object: "employee", actions: ["update"], scope: "self" },
    ],
  });

  await expect(
    transact((tx) => records.setLabels(editor, tx, recordType, recordId, [id])),
  ).rejects.toMatchObject({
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
