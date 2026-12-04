import {
  createRecordHistoryReaderService,
  customFieldsService,
  employeeRecordType,
  employeeServices,
} from "@broccoli/api/testing";
import type { CustomFieldDeclaration } from "@broccoli/sdk/customFields";
import type { Orm } from "@broccoli/sdk/db";

import { ADMIN, EXAMPLE_FIELDS, expect, loadedExampleFields, signedIn, test } from "#test/support";

test("keeps person history scoped after the field is inactive and after its module leaves", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const person = await seed.employee({ firstName: "Avery", lastName: "Stone" });
  const caller = selfReader(orm, id);
  const customFields = await loadedExampleFields(orm);
  await employeeServices(orm, { customFields }).updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: "example.accountOwner", valueJson: person.id }],
  });
  const inactive = EXAMPLE_FIELDS.map((field) =>
    field.id === "example.accountOwner" ? { ...field, active: false } : field,
  );

  for (const declarations of [inactive, undefined]) {
    const reader = await restartHistoryReader(orm, declarations);
    const { edges } = await reader.readHistory(caller, "employee", id, {});
    const lines = edges.map(({ node }) => node);
    const restricted = await reader.hideOutOfScopeReferences(caller, lines);
    const admin = await reader.hideOutOfScopeReferences(ADMIN, lines);

    expect(restricted).toMatchObject([
      {
        changes: [
          { field: "example.accountOwner", newHidden: true, newValue: null, newLabel: null },
        ],
      },
    ]);
    expect(admin).toMatchObject([
      {
        changes: [
          {
            field: "example.accountOwner",
            newHidden: false,
            newValue: person.id,
            newLabel: "Avery Stone",
          },
        ],
      },
    ]);
  }
});

test("reads a deleted account owner as an empty person field", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  const person = await seed.employee();
  const customFields = await loadedExampleFields(orm);
  const employees = employeeServices(orm, { customFields });
  await employees.updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: "example.accountOwner", valueJson: person.id }],
  });

  await employees.deleteEmployee(ADMIN, { id: person.id });

  const values = (await customFields.readValues(ADMIN, "employee", [id])).get(id)!;
  expect(values.find(({ field }) => field.id === "example.accountOwner")?.value).toBeNull();
});

test("keeps the account owner's id when the caller can read only their own employee record", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const person = await seed.employee();
  const caller = selfReader(orm, id);
  const customFields = await loadedExampleFields(orm);
  await employeeServices(orm, { customFields }).updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: "example.accountOwner", valueJson: person.id }],
  });

  const values = (await customFields.readValues(caller, "employee", [id])).get(id)!;

  expect(values.find(({ field }) => field.id === "example.accountOwner")?.value).toBe(person.id);
});

test("hides earlier territory history from an admin after it becomes sensitive and after its module leaves", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const customFields = await loadedExampleFields(orm);
  const employees = employeeServices(orm, { customFields });
  await employees.updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: "example.territory", valueJson: "north" }],
  });
  await employees.updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: "example.territory", valueJson: "south" }],
  });
  const sensitive = EXAMPLE_FIELDS.map((field) =>
    field.id === "example.territory" ? { ...field, sensitive: true } : field,
  );

  for (const declarations of [sensitive, undefined]) {
    const reader = await restartHistoryReader(orm, declarations);
    const { edges } = await reader.readHistory(ADMIN, "employee", id, {});
    const visible = await reader.hideOutOfScopeReferences(
      ADMIN,
      edges.map(({ node }) => node),
    );

    const hidden = {
      field: "example.territory",
      oldHidden: true,
      newHidden: true,
      oldValue: null,
      newValue: null,
      oldLabel: null,
      newLabel: null,
    };
    expect
      .soft(
        visible.map((line) => line.changes),
        declarations ? "sensitive field" : "absent module",
      )
      .toEqual([[hidden], [hidden]]);
  }
});

function selfReader(orm: Orm, employeeId: string) {
  return signedIn(orm, {
    employeeId,
    grants: [{ key: "employee.read.self", object: "employee", actions: ["read"], scope: "self" }],
  });
}

async function restartHistoryReader(orm: Orm, fields?: CustomFieldDeclaration[]) {
  const customFields = customFieldsService(orm, fields ? [{ id: "example", fields }] : []);
  await customFields.load();
  return createRecordHistoryReaderService(
    orm,
    customFields.addTo({ employee: employeeRecordType(orm) }),
  );
}
