import { onTestFinished } from "vitest";

import {
  EXAMPLE_FIELDS,
  EXAMPLE_SALARY,
  exampleFieldsModule,
  expect,
  optionalModules,
  signInEmployee,
  test,
  TestEnv,
} from "#test/support";

const update = `mutation Update($input: EmployeeUpdateInput!) {
  employees { update(input: $input) {
    employee { id }
    historyLine { operation changes { field newValue newLabel } }
    error { __typename ... on InvalidInputError { fields { field code } } }
  } }
}`;

const read = `query Fields($id: ID!) {
  employee(id: $id) { fields { field { id module type label position inList sensitive options { id label position active } } customFieldType valueJson } }
}`;

test("an admin saves a territory and reads its field and history through GraphQL", async () => {
  const env = await startWithExampleFields();
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Avery", ["ADMIN"]);
  const { id } = await env.seed.employee();

  const saved = await browser.graphql(update, {
    input: { id, fields: [{ fieldId: "example.territory", valueJson: "north" }] },
  });
  expect(await saved.json()).toEqual({
    data: {
      employees: {
        update: {
          employee: { id },
          historyLine: {
            operation: "UPDATED",
            changes: [{ field: "fields.example.territory", newValue: "north", newLabel: "North" }],
          },
          error: null,
        },
      },
    },
  });

  const response = await browser.graphql(read, { id });
  const body = (await response.json()) as { data: { employee: { fields: unknown[] } } };
  expect(body).not.toHaveProperty("errors");
  expect(body.data.employee.fields[0]).toEqual({
    field: {
      id: "example.territory",
      module: "example",
      type: "CHOICE",
      label: "Territory",
      position: 10,
      inList: true,
      sensitive: false,
      options: [
        { id: "north", label: "North", position: 10, active: true },
        { id: "south", label: "South", position: 20, active: true },
        { id: "west", label: "West", position: 30, active: false },
      ],
    },
    customFieldType: "CHOICE",
    valueJson: "north",
  });
});

test("hides the reason for an edit to a now-sensitive field even when only reasons are requested", async () => {
  const env = await startWithExampleFields();
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Avery", ["ADMIN"]);
  const { id } = await env.seed.employee();
  for (const edit of [
    { jobTitle: "Engineer", changeReason: "Joined the team" },
    {
      fields: [{ fieldId: "example.territory", valueJson: "north" }],
      changeReason: "Leads the northern region",
    },
  ]) {
    const saved = await browser.graphql(update, { input: { id, ...edit } });
    expect(await saved.json()).toMatchObject({
      data: { employees: { update: { employee: { id }, error: null } } },
    });
  }
  const sensitive = EXAMPLE_FIELDS.map((field) =>
    field.id === "example.territory" ? { ...field, sensitive: true } : field,
  );
  await env.restart({
    modules: [
      ...optionalModules({ timeOff: true, expenses: false }),
      exampleFieldsModule(sensitive),
    ],
  });

  for (const selection of ["reason", "reason changes { field }"]) {
    const response = await browser.graphql(
      `query History($id: ID!) {
      employee(id: $id) { history { edges { node { ${selection} } } } }
    }`,
      { id },
    );

    expect.soft(await response.json(), selection).toMatchObject({
      data: {
        employee: {
          history: {
            edges: [{ node: { reason: null } }, { node: { reason: "Joined the team" } }],
          },
        },
      },
    });
  }
});

test("returns the refused custom field and code in the mutation payload", async () => {
  const env = await startWithExampleFields();
  const { browser } = await env.signInAsOwner();
  const { id } = await env.seed.employee();

  const response = await browser.graphql(update, {
    input: { id, fields: [{ fieldId: "example.territory", valueJson: "nowhere" }] },
  });

  expect(await response.json()).toEqual({
    data: {
      employees: {
        update: {
          employee: null,
          historyLine: null,
          error: {
            __typename: "InvalidInputError",
            fields: [{ field: "example.territory", code: "not_found" }],
          },
        },
      },
    },
  });
});

test("returns an empty Employee.fields list in a build without the declaring module", async ({
  env,
}) => {
  await env.restart({ modules: optionalModules({ timeOff: true, expenses: false }) });
  const { browser } = await env.signInAsOwner();
  const { id } = await env.seed.employee();

  const response = await browser.graphql(read, { id });

  expect(await response.json()).toEqual({ data: { employee: { fields: [] } } });
});

test("lists people matching a department and a custom field, in territory option order", async () => {
  const env = await startWithExampleFields();
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Avery", ["ADMIN"]);
  const department = await env.seed.department("Sales");
  const south = await env.seed.employee({ firstName: "Ada", departmentId: department.id });
  const north = await env.seed.employee({ firstName: "Zoe", departmentId: department.id });
  const outsideDepartment = await env.seed.employee();
  await env.seed.employee({ departmentId: department.id });
  for (const [id, territory] of [
    [south.id, "south"],
    [north.id, "north"],
    [outsideDepartment.id, "north"],
  ]) {
    const saved = await browser.graphql(update, {
      input: { id, fields: [{ fieldId: "example.territory", valueJson: territory }] },
    });
    expect(await saved.json()).toMatchObject({
      data: { employees: { update: { employee: { id }, error: null } } },
    });
  }

  const response = await browser.graphql(
    `query EmployeesByFields($fields: [RecordFieldFilter!]!) {
      customFields(on: "Employee") { id inList }
      taskFields: customFields(on: "Task") { id }
      employees(orderBy: { field: CUSTOM_FIELD, customFieldId: "example.territory" },
                filter: { fields: $fields }) {
        edges { node { id } }
      }
    }`,
    {
      fields: [
        { field: "department", inJson: [department.id] },
        { field: "example.territory", isEmpty: false },
      ],
    },
  );

  expect(await response.json()).toEqual({
    data: {
      taskFields: [],
      customFields: expect.arrayContaining([{ id: "example.territory", inList: true }]) as unknown,
      employees: { edges: [{ node: { id: north.id } }, { node: { id: south.id } }] },
    },
  });
});

test("returns a list argument error for an unknown custom sort field", async () => {
  const env = await startWithExampleFields();
  const { browser } = await env.signInAsOwner();

  const response = await browser.graphql(`query {
    employees(orderBy: { field: CUSTOM_FIELD, customFieldId: "example.unknown" }) {
      edges { node { id } }
    }
  }`);

  expect(await response.json()).toMatchObject({
    data: null,
    errors: [
      {
        message: "The input is invalid.",
        path: ["employees"],
        extensions: {
          code: "INVALID_INPUT",
          fieldErrors: [{ field: "orderBy.customFieldId", code: "not_found" }],
        },
      },
    ],
  });
});

test("a wildcard admin sees ordinary list fields and is refused salary sorting", async () => {
  const env = await startWithExampleFields([...EXAMPLE_FIELDS, EXAMPLE_SALARY]);
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Avery", ["ADMIN"]);

  const fields = await browser.graphql(`query { customFields(on: "Employee") { id } }`);
  expect(await fields.json()).toEqual({
    data: {
      customFields: EXAMPLE_FIELDS.filter(({ on }) => on === "Employee").map(({ id }) => ({ id })),
    },
  });

  const sorted = await browser.graphql(`query {
    employees(orderBy: { field: CUSTOM_FIELD, customFieldId: "example.salary" }) {
      edges { node { id } }
    }
  }`);

  expect(await sorted.json()).toMatchObject({
    data: null,
    errors: [
      {
        path: ["employees"],
        message: "The input is invalid.",
        extensions: {
          code: "INVALID_INPUT",
          fieldErrors: [{ field: "orderBy.customFieldId", code: "not_found" }],
        },
      },
    ],
  });
});

async function startWithExampleFields(fields = EXAMPLE_FIELDS) {
  const env = await TestEnv.start({
    modules: [...optionalModules({ timeOff: true, expenses: false }), exampleFieldsModule(fields)],
  });
  onTestFinished(() => env.stop());
  return env;
}
