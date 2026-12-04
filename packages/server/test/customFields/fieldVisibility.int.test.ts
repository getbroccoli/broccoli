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

test.for(["before load", "after load is refused"] as const)(
  "reports employee history as unavailable %s",
  async (stage, { orm, seed }) => {
    const { id } = await seed.employee();
    const customFields = await loadedExampleFields(orm);
    await employeeServices(orm, { customFields }).updateEmployee(ADMIN, {
      id,
      fields: [{ fieldId: "example.territory", valueJson: "north" }],
    });

    const fields =
      stage === "before load"
        ? EXAMPLE_FIELDS
        : EXAMPLE_FIELDS.map((field) =>
            field.id === "example.territory"
              ? { ...field, type: "text" as const, options: [] }
              : field,
          );
    const restarted = customFieldsService(orm, [{ id: "example", fields }]);
    if (stage === "after load is refused") {
      await expect(restarted.load()).rejects.toMatchObject({
        name: "CustomFieldDefinitionsRefused",
        message:
          "Module example: custom field example.territory cannot change its type from choice to text.",
      });
    }
    const reader = createRecordHistoryReaderService(
      orm,
      restarted.addTo({ employee: employeeRecordType(orm) }),
    );
    const { edges } = await reader.readHistory(ADMIN, "employee", id, {});
    expect(edges).toHaveLength(1);

    await expect(
      reader.hideOutOfScopeReferences(
        ADMIN,
        edges.map(({ node }) => node),
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "History is unavailable until the server is ready.",
    });
  },
);

test.for([
  {
    behaviour: "excludes a line when its only matching field is sensitive",
    filter: { changingAnyOf: ["example.territory"] },
    included: false,
  },
  {
    behaviour: "excludes a line when a wildcard matches only its sensitive field",
    filter: { changingAnyOf: ["example.*"] },
    included: false,
  },
  {
    behaviour: "keeps a line when changingNoneOf names its sensitive field",
    filter: { changingNoneOf: ["example.territory"] },
    included: true,
  },
  {
    behaviour: "finds a built-in change on a line that also changed a sensitive field",
    filter: { changingAnyOf: ["jobTitle"] },
    included: true,
  },
])("$behaviour", async ({ filter, included }, { orm, seed }) => {
  const { id } = await seed.employee({ jobTitle: "Engineer" });
  const customFields = await loadedExampleFields(orm);
  const { historyLine } = await employeeServices(orm, { customFields }).updateEmployee(ADMIN, {
    id,
    jobTitle: "Lead",
    fields: [{ fieldId: "example.territory", valueJson: "north" }],
  });
  const reader = await restartHistoryReader(
    orm,
    EXAMPLE_FIELDS.map((field) =>
      field.id === "example.territory" ? { ...field, sensitive: true } : field,
    ),
  );

  const page = await reader.readHistory(ADMIN, "employee", id, filter);

  expect(page.edges.map(({ node }) => node.id)).toEqual(included ? [historyLine!.id] : []);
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
