import type { Orm } from "@getbroccoli/sdk/db";
import type { LabelColour, RecordTypeRegistration } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  createLogger,
  employeeRecordType,
  expect,
  OWNER,
  recordHistory,
  signedIn,
  test,
  testTransactor,
  type TestSeed,
} from "#test/support";

import { createRecordColourService, createRecordHistoryReaderService } from "./app";

const recordType = "example";

test("gives a record a colour and tells it in the record's history", async ({ orm, seed }) => {
  const { id: recordId } = await seed.employee();
  const { setColour, colourOf } = colours(orm);

  await setColour(OWNER, recordId, "green");

  expect(await colourOf(recordId)).toBe("green");
  expect(await colourChanges(orm, recordId)).toEqual([
    { field: "recordColour", oldValue: null, newValue: "green" },
  ]);
});

test("replaces a record's colour", async ({ orm, seed }) => {
  const { id: recordId } = await seed.employee();
  const { setColour, colourOf } = colours(orm);
  await setColour(OWNER, recordId, "green");

  await setColour(OWNER, recordId, "purple");

  expect(await colourOf(recordId)).toBe("purple");
  expect(await colourChanges(orm, recordId)).toContainEqual({
    field: "recordColour",
    oldValue: "green",
    newValue: "purple",
  });
});

test("takes a record's colour away", async ({ orm, seed }) => {
  const { id: recordId } = await seed.employee();
  const { setColour, colourOf } = colours(orm);
  await setColour(OWNER, recordId, "green");

  await setColour(OWNER, recordId, null);

  expect(await colourOf(recordId)).toBeUndefined();
  expect(await colourChanges(orm, recordId)).toContainEqual({
    field: "recordColour",
    oldValue: "green",
    newValue: null,
  });
});

test("adds nothing to history when the record already has the colour", async ({ orm, seed }) => {
  const { id: recordId } = await seed.employee();
  const { setColour } = colours(orm);
  await setColour(OWNER, recordId, "green");

  await setColour(OWNER, recordId, "green");

  expect(await colourChanges(orm, recordId)).toHaveLength(1);
});

test("refuses a reader who may not change the record", async ({ orm, seed }) => {
  const { id: recordId } = await seed.employee();
  const { setColour, colourOf } = colours(orm);
  const reader = await signedInWith(orm, seed, { employeeId: recordId, actions: ["read"] });

  await expect(setColour(reader, recordId, "green")).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot change the colour of this record.",
  });
  expect(await colourOf(recordId)).toBeUndefined();
});

test("lets whoever may update a record colour it, even when its type has no editable field", async ({
  orm,
  seed,
}) => {
  const { id: recordId } = await seed.employee();
  const { setColour, colourOf, maySetColour } = colours(orm, { editableFields: [] });
  const editor = await signedInWith(orm, seed, {
    employeeId: recordId,
    actions: ["read", "update"],
  });

  await setColour(editor, recordId, "green");

  expect(await colourOf(recordId)).toBe("green");
  expect(await maySetColour(editor, recordId)).toBe(true);
});

test("tells a reader that they may not set the colour", async ({ orm, seed }) => {
  const { id: recordId } = await seed.employee();
  const reader = await signedInWith(orm, seed, { employeeId: recordId, actions: ["read"] });

  expect(await colours(orm).maySetColour(reader, recordId)).toBe(false);
});

test("hides a record from a person who may not read it", async ({ orm, seed }) => {
  const { id: recordId } = await seed.employee();
  const { id: employeeId } = await seed.employee();
  const colleague = await signedInWith(orm, seed, { employeeId, actions: ["read", "update"] });

  await expect(colours(orm).setColour(colleague, recordId, "green")).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "Record not found.",
  });
});

test("leaves out the colours of records the caller cannot read", async ({ orm, seed }) => {
  const { id: recordId } = await seed.employee();
  const { id: employeeId } = await seed.employee();
  const colleague = await signedInWith(orm, seed, { employeeId, actions: ["read"] });
  const { setColour, colourOf } = colours(orm);
  await setColour(OWNER, recordId, "green");

  expect(await colourOf(recordId, colleague)).toBeUndefined();
});

test("refuses a record that is gone", async ({ orm }) => {
  await expect(
    colours(orm).setColour(OWNER, "0197a3c0-0000-7000-8000-000000000000", "green"),
  ).rejects.toMatchObject({ code: "NOT_FOUND", message: "Record not found." });
});

test("refuses a read-only agent whose person may change the record", async ({ orm, seed }) => {
  const { id: recordId } = await seed.employee();
  const agent = await signedInWith(orm, seed, {
    employeeId: recordId,
    actions: ["read", "update"],
    agentConnection: { id: "connection-1", scopes: ["broccoli:read"] },
  });

  const { setColour, maySetColour } = colours(orm);
  expect(await maySetColour(agent, recordId)).toBe(false);
  await expect(setColour(agent, recordId, "green")).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Allow your agent to change things in Broccoli first.",
  });
});

test("neither sets nor shows a colour on a type that does not turn colours on", async ({
  orm,
  seed,
}) => {
  const { id: recordId } = await seed.employee();
  await colours(orm).setColour(OWNER, recordId, "green");
  const off = colours(orm, { colour: false });

  await expect(off.setColour(OWNER, recordId, "purple")).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  expect(await off.colourOf(recordId)).toBeUndefined();
});

function colours(
  orm: Orm,
  { colour = true, editableFields }: { colour?: boolean; editableFields?: [] } = {},
) {
  const permissions = editableFields && { permissions: { object: "employee", editableFields } };
  const registry = {
    [recordType]: { ...employeeRecordType(orm), ...permissions, colour } as RecordTypeRegistration,
  };
  const reader = createRecordHistoryReaderService(orm, registry);
  const service = createRecordColourService({
    orm,
    registry,
    transact: testTransactor(orm),
    logger: createLogger("silent"),
  });
  return {
    setColour: (ctx: SecurityContext, recordId: string, chosen: LabelColour | null) =>
      service.setColour(ctx, { recordType, recordId, colour: chosen }),
    colourOf: async (recordId: string, ctx: SecurityContext = OWNER) =>
      (await service.readColours(ctx, recordType, [recordId])).get(recordId),
    maySetColour: async (ctx: SecurityContext, recordId: string) =>
      (await reader.readAccess(ctx, recordType, [recordId])).get(recordId)?.canSetColour,
  };
}

async function colourChanges(orm: Orm, recordId: string) {
  const { edges } = await recordHistory.read(orm, recordType, recordId, {});
  return edges.flatMap(({ node }) =>
    node.changes.map(({ field, oldValue, newValue }) => ({ field, oldValue, newValue })),
  );
}

async function signedInWith(
  orm: Orm,
  seed: TestSeed,
  {
    employeeId,
    actions,
    agentConnection,
  }: {
    employeeId: string;
    actions: ("read" | "update")[];
    agentConnection?: { id: string; scopes: string[] };
  },
) {
  const ctx = signedIn(orm, {
    employeeId,
    grants: [{ key: "employee.test.self", object: "employee", actions, scope: "self" }],
    agentConnection,
  });
  await seed.user({ id: ctx.user!.userId, email: ctx.user!.email });
  return ctx;
}
