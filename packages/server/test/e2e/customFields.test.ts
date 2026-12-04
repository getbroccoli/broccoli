import { onTestFinished } from "vitest";

import {
  EXAMPLE_FIELDS,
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
      inList: false,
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
    modules: [...optionalModules({ timeOff: true }), exampleFieldsModule(sensitive)],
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
  const { browser } = await env.signInAsOwner();
  const { id } = await env.seed.employee();

  const response = await browser.graphql(read, { id });

  expect(await response.json()).toEqual({ data: { employee: { fields: [] } } });
});

async function startWithExampleFields() {
  const env = await TestEnv.start({
    modules: [...optionalModules({ timeOff: true }), exampleFieldsModule()],
  });
  onTestFinished(() => env.stop());
  return env;
}
