import type { Grant } from "@getbroccoli/sdk/security";

import {
  actingAs,
  ADMIN,
  EXAMPLE_RECORD,
  EXAMPLE_REGISTRATION,
  READABLE_EXAMPLE_REGISTRATION,
  expect,
  OWNER,
  signedIn,
  SYSTEM,
  test,
} from "#test/support";

import { createRecordHistoryReaderService } from ".";

test("refuses history of an unregistered type", async ({ orm }) => {
  const reader = createRecordHistoryReaderService(orm, {});

  await expect(
    reader.readHistory(OWNER, "example", EXAMPLE_RECORD.recordId, {}),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot read this history.",
  });
});

test("refuses history when the record's subject is out of scope", async ({ orm, seed }) => {
  const employee = await seed.employee();
  const other = await seed.employee();
  const ctx = signedIn(orm, {
    employeeId: employee.id,
    grants: [READ_SELF],
  });
  const reader = createRecordHistoryReaderService(orm, {
    example: {
      ...EXAMPLE_REGISTRATION,
      subjectsOf: () => Promise.resolve(new Map([[EXAMPLE_RECORD.recordId, other.id]])),
    },
  });

  await expect(
    reader.readHistory(ctx, "example", EXAMPLE_RECORD.recordId, {}),
  ).rejects.toMatchObject({ code: "FORBIDDEN", message: "You are not allowed to do this." });
});

test("reads records through their subjects, including two records of the same subject", async ({
  orm,
  seed,
}) => {
  const employee = await seed.employee();
  const other = await seed.employee();
  const ctx = signedIn(orm, {
    employeeId: employee.id,
    grants: [READ_SELF],
  });
  const reader = createRecordHistoryReaderService(orm, {
    example: {
      ...EXAMPLE_REGISTRATION,
      subjectsOf: () =>
        Promise.resolve(
          new Map([
            ["example-1", employee.id],
            ["example-2", other.id],
            ["example-3", employee.id],
          ]),
        ),
      loadRecords: () =>
        Promise.resolve(
          new Map([
            ["example-1", { title: "First" }],
            ["example-2", { title: "Hidden" }],
            ["example-3", { title: "Third" }],
          ]),
        ),
    },
  });

  const records = await reader.readRecords(ctx, "example", ["example-1", "example-2", "example-3"]);

  expect(records).toEqual(
    new Map([
      ["example-1", { title: "First", __typename: "Example" }],
      ["example-3", { title: "Third", __typename: "Example" }],
    ]),
  );
});

test("reads only records allowed by the record type's own rule", async ({ orm }) => {
  const reader = createRecordHistoryReaderService(orm, {
    example: {
      ...READABLE_EXAMPLE_REGISTRATION,
      loadRecords: () =>
        Promise.resolve(
          new Map([
            ["example-1", { id: "example-1", title: "Allowed" }],
            ["example-2", { id: "example-2", title: "Excluded" }],
          ]),
        ),
    },
  });

  const records = await reader.readRecords(OWNER, "example", ["example-1", "example-2"]);

  expect(records).toEqual(
    new Map([["example-1", { id: "example-1", title: "Allowed", __typename: "Example" }]]),
  );
});

test("history returns only the rows and values exposed by the record port", async ({ orm }) => {
  const shown = { id: "first", title: "First", values: { title: "First" } };
  const hidden = { id: "second", title: "Second", values: { title: "Second" } };
  const reader = createRecordHistoryReaderService(orm, {
    example: {
      ...EXAMPLE_REGISTRATION,
      graphqlType: "RecordRow",
      permissions: { object: "example", editableFields: [] },
      subjectsOf: () =>
        Promise.resolve(
          new Map([
            [shown.id, "public"],
            [hidden.id, "public"],
          ]),
        ),
      loadRecords: () =>
        Promise.resolve(
          new Map<string, unknown>([
            [shown.id, { ...shown, values: { ...shown.values, note: "Internal" } }],
            [hidden.id, hidden],
          ]),
        ),
      port: {
        label: "Example",
        labelPlural: "Examples",
        title: "title",
        fields: [{ name: "title", label: "Title", kind: "text" }],
        list: () => {
          throw new Error("Unexpected list");
        },
        read: () => Promise.resolve(new Map([[shown.id, shown]])),
      },
    },
  });

  const records = await reader.readRecords(SYSTEM, "example", [shown.id, hidden.id]);

  expect(records).toEqual(
    new Map([[shown.id, { ...shown, __typename: "RecordRow", recordType: "example" }]]),
  );
});

test("keeps records with their own reading rule read-only even for the owner", async ({ orm }) => {
  const reader = createRecordHistoryReaderService(orm, { example: READABLE_EXAMPLE_REGISTRATION });

  const access = await reader.readAccess(OWNER, "example", [EXAMPLE_RECORD.recordId]);

  expect(access).toEqual(
    new Map([
      [EXAMPLE_RECORD.recordId, { canUpdate: false, canDelete: false, editableFields: [] }],
    ]),
  );
});

test("OwnReading access reports canDelete from deletableIds", async ({ orm }) => {
  const reader = createRecordHistoryReaderService(orm, {
    example: {
      graphqlType: "Example",
      canonicalId: (recordId) => recordId,
      loadRecords: () => Promise.resolve(new Map()),
      readableIds: (_ctx, ids) => Promise.resolve(new Set(ids)),
      editableFields: ["name"],
      editableIds: () => Promise.resolve(new Set(["both", "editable"])),
      deletableIds: () => Promise.resolve(new Set(["both", "deletable"])),
    },
  });

  const access = await reader.readAccess(OWNER, "example", ["both", "editable", "deletable"]);

  expect(access).toEqual(
    new Map([
      ["both", { canUpdate: true, canDelete: true, editableFields: ["name"] }],
      ["editable", { canUpdate: true, canDelete: false, editableFields: ["name"] }],
      ["deletable", { canUpdate: false, canDelete: true, editableFields: [] }],
    ]),
  );
});

test.for(["self", "all"] as const)(
  "reads public records with self but allows updating them only with all (%s)",
  async (scope, { orm, seed }) => {
    const employee = await seed.employee();
    const ctx = signedIn(orm, {
      employeeId: employee.id,
      grants: [READ_SELF, { ...UPDATE_SELF, scope }],
    });
    const registration = {
      ...EXAMPLE_REGISTRATION,
      subjectsOf: () => Promise.resolve(new Map([["example-1", "public"]])),
      loadRecords: () => Promise.resolve(new Map([["example-1", { title: "Public" }]])),
    };
    const reader = createRecordHistoryReaderService(orm, { example: registration });

    const records = await reader.readRecords(ctx, "example", ["example-1"]);
    const access = await reader.readAccess(ctx, "example", ["example-1"]);

    expect(records).toEqual(new Map([["example-1", { title: "Public", __typename: "Example" }]]));
    expect(access.get("example-1")).toEqual({
      canUpdate: scope === "all",
      canDelete: false,
      editableFields: scope === "all" ? ["title"] : [],
    });
  },
);

test("refuses public history and hides embedded public records without a read grant", async ({
  orm,
  seed,
}) => {
  const employee = await seed.employee();
  const ctx = signedIn(orm, {
    employeeId: employee.id,
    grants: [UPDATE_SELF],
  });
  const reader = createRecordHistoryReaderService(orm, {
    example: {
      ...EXAMPLE_REGISTRATION,
      subjectsOf: () => Promise.resolve(new Map([["example-1", "public"]])),
      loadRecords: () => Promise.resolve(new Map([["example-1", { title: "Public" }]])),
    },
  });

  await expect(reader.readHistory(ctx, "example", "example-1", {})).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You are not allowed to do this.",
  });
  expect(await reader.readRecords(ctx, "example", ["example-1"])).toEqual(new Map());
});

test("answers access through each subject and allows deleting the owner's non-employee records", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  const employee = await seed.employee({ userId: owner.user!.userId });
  const other = await seed.employee();
  const ctx = signedIn(orm, {
    employeeId: employee.id,
    grants: [
      UPDATE_SELF,
      { key: "example.delete.self", object: "example", actions: ["delete"], scope: "self" },
    ],
  });
  const registration = {
    ...EXAMPLE_REGISTRATION,
    subjectsOf: () =>
      Promise.resolve(
        new Map([
          ["example-1", employee.id],
          ["example-2", other.id],
          ["example-3", employee.id],
        ]),
      ),
  };
  const reader = createRecordHistoryReaderService(orm, { example: registration });

  const access = await reader.readAccess(ctx, "example", ["example-1", "example-2", "example-3"]);

  expect(access).toEqual(
    new Map([
      ["example-1", { canUpdate: true, canDelete: true, editableFields: ["title"] }],
      ["example-2", { canUpdate: false, canDelete: false, editableFields: [] }],
      ["example-3", { canUpdate: true, canDelete: true, editableFields: ["title"] }],
    ]),
  );
});

test("an admin can delete an employee only when using their own identity", async ({
  orm,
  seed,
}) => {
  const colleague = await seed.employee();
  const employee = await seed.employee();
  const acting = actingAs(orm, { actor: ADMIN, employeeId: colleague.id, profiles: ["ADMIN"] });

  const ownAccess = await ADMIN.recordAccess("employee", [employee.id]);
  const actingAccess = await acting.recordAccess("employee", [employee.id]);

  expect(ownAccess.get(employee.id)?.canDelete).toBe(true);
  expect(actingAccess.get(employee.id)?.canDelete).toBe(false);
});

test("permits writing a public record only with update on all", async ({ orm, seed }) => {
  const employee = await seed.employee();
  const narrow = signedIn(orm, {
    employeeId: employee.id,
    grants: [UPDATE_SELF],
  });
  const broad = signedIn(orm, {
    employeeId: employee.id,
    grants: [{ ...UPDATE_SELF, scope: "all" }],
  });

  await expect(narrow.requireWrite("example", ["public"], ["title"])).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You are not allowed to do this.",
  });
  await expect(broad.requireWrite("example", ["public"], ["title"])).resolves.toBeUndefined();
});

const READ_SELF: Grant = {
  key: "example.read.self",
  object: "example",
  actions: ["read"],
  scope: "self",
};
const UPDATE_SELF: Grant = {
  key: "example.update.self",
  object: "example",
  actions: ["update"],
  scope: "self",
  fields: ["title"],
};
