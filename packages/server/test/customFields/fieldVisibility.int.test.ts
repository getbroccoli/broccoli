import {
  createRecordHistoryReaderService,
  customFieldsService,
  employeeRecordType,
  employeeServices,
  recordsHandle,
} from "@getbroccoli/api/testing";
import type { CustomFieldDeclaration } from "@getbroccoli/sdk/customFields";
import type { Orm } from "@getbroccoli/sdk/db";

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
    changeReason: "New account owner",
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
        reason: "New account owner",
        changes: [
          { field: "fields.example.accountOwner", newHidden: true, newValue: null, newLabel: null },
        ],
      },
    ]);
    expect(admin).toMatchObject([
      {
        changes: [
          {
            field: "fields.example.accountOwner",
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

  for (const declarations of [sensitiveTerritory, undefined]) {
    const reader = await restartHistoryReader(orm, declarations);
    const { edges } = await reader.readHistory(ADMIN, "employee", id, {});
    const visible = await reader.hideOutOfScopeReferences(
      ADMIN,
      edges.map(({ node }) => node),
    );

    const hidden = {
      field: "fields.example.territory",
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

test("hides the reason for a line with a sensitive change and keeps an ordinary edit's reason", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const customFields = await loadedExampleFields(orm);
  const employees = employeeServices(orm, { customFields });
  await employees.updateEmployee(ADMIN, {
    id,
    jobTitle: "Engineer",
    changeReason: "Joined the team",
  });
  await employees.updateEmployee(ADMIN, {
    id,
    jobTitle: "Lead",
    fields: [{ fieldId: "example.territory", valueJson: "north" }],
    changeReason: "Leads the northern region",
  });
  const reader = await restartHistoryReader(orm, sensitiveTerritory);
  const { edges } = await reader.readHistory(ADMIN, "employee", id, {});

  const visible = await reader.hideOutOfScopeReferences(
    ADMIN,
    edges.map(({ node }) => node),
  );

  expect(visible.map((line) => line.reason)).toEqual([null, "Joined the team"]);
});

test("hides sensitive field values and labels in history read through the SDK records handle", async ({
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
  const restarted = await loadedExampleFields(orm, sensitiveTerritory);
  const records = recordsHandle(orm, restarted.addTo({ employee: employeeRecordType(orm) }));

  const page = await records.readHistory(ADMIN, "employee", id, { first: 1 });

  expect(page.edges).toMatchObject([
    {
      node: {
        changes: [
          {
            field: "fields.example.territory",
            oldHidden: true,
            newHidden: true,
            oldValue: null,
            oldLabel: null,
            newValue: null,
            newLabel: null,
          },
        ],
      },
    },
  ]);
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

    const loaded = createRecordHistoryReaderService(
      orm,
      customFields.addTo({ employee: employeeRecordType(orm) }),
    );
    const { edges } = await loaded.readHistory(ADMIN, "employee", id, {});
    expect(edges).toHaveLength(1);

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
    const unavailable = {
      code: "CONFLICT",
      message: "History is unavailable until the server is ready.",
    };

    await expect(reader.readHistory(ADMIN, "employee", id, {})).rejects.toMatchObject(unavailable);
    await expect(reader.hideOutOfScopeReferences(ADMIN, [edges[0]!.node])).rejects.toMatchObject(
      unavailable,
    );
  },
);

test.for([
  {
    behaviour: "excludes a line when its only matching field is sensitive",
    filter: { changingAnyOf: ["fields.example.territory"] },
    included: false,
  },
  {
    behaviour: "excludes a line when a wildcard matches only its sensitive field",
    filter: { changingAnyOf: ["fields.example.*"] },
    included: false,
  },
  {
    behaviour: "keeps a line when changingNoneOf names its sensitive field",
    filter: { changingNoneOf: ["fields.example.territory"] },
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
  const reader = await restartHistoryReader(orm, sensitiveTerritory);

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

const sensitiveTerritory = EXAMPLE_FIELDS.map((field) =>
  field.id === "example.territory" ? { ...field, sensitive: true } : field,
);
