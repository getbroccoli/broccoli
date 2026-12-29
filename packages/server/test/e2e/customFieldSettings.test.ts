import {
  type Browser,
  exampleFieldsModule,
  expect,
  optionalModules,
  signInEmployee,
  test,
  type TestEnv,
} from "#test/support";

/** The fields Expenses adds to people in every build here. */
const expensesFields = [{ id: "expenses.supplierCode" }, { id: "expenses.payrollNumber" }];

test("an admin adds T-shirt size to people, sets it, sorts by it and makes it inactive", async ({
  env,
}) => {
  const admin = await signInAdmin(env);
  const ada = await env.seed.employee({ firstName: "Ada" });
  const zoe = await env.seed.employee({ firstName: "Zoe" });

  const created = await admin.graphql(create, { input: tShirtSize });
  expect(await created.json()).toEqual({
    data: {
      customFields: {
        create: {
          field: {
            id: "custom.tShirtSize",
            module: "custom",
            label: "T-shirt size",
            type: "CHOICE",
            position: 12,
            inList: true,
            active: true,
            addedInSettings: true,
            options: [
              { id: "s", label: "S", active: true },
              { id: "m", label: "M", active: true },
              { id: "l", label: "L", active: true },
            ],
          },
          error: null,
        },
      },
    },
  });

  const saved = await admin.graphql(updateEmployee, {
    input: { id: zoe.id, fields: [{ fieldId: "custom.tShirtSize", valueJson: "s" }] },
  });
  const line = { changes: [{ field: "fields.custom.tShirtSize", newValue: "s", newLabel: "S" }] };
  expect(await saved.json()).toEqual({
    data: { employees: { update: { employee: { id: zoe.id }, historyLine: line, error: null } } },
  });
  await admin.graphql(updateEmployee, {
    input: { id: ada.id, fields: [{ fieldId: "custom.tShirtSize", valueJson: "m" }] },
  });

  const sorted = await admin.graphql(`query {
    employees(orderBy: { field: CUSTOM_FIELD, customFieldId: "custom.tShirtSize" },
              filter: { fields: [{ field: "custom.tShirtSize", isEmpty: false }] }) {
      edges { node { id } }
    }
  }`);
  expect(await sorted.json()).toEqual({
    data: { employees: { edges: [{ node: { id: zoe.id } }, { node: { id: ada.id } }] } },
  });

  const inactive = await admin.graphql(update, {
    input: { id: "custom.tShirtSize", active: false },
  });
  expect(await inactive.json()).toMatchObject({
    data: { customFields: { update: { field: { active: false }, error: null } } },
  });

  const read = await admin.graphql(readEmployee, { id: zoe.id });
  expect(await read.json()).toEqual({
    data: {
      employee: {
        fields: expensesFields.map((field) => ({ field })),
        history: { edges: [{ node: line }] },
      },
    },
  });
});

test("an admin adds a field to tasks, the assignee sets it, and it goes once inactive", async ({
  env,
}) => {
  const admin = await signInAdmin(env);
  const assignee = await signInEmployee(env, "Morgan");
  const asker = await signInEmployee(env, "Charlie");
  const { id } = await env.seed.task({
    assigneeEmployeeId: assignee.id,
    askedByEmployeeId: asker.id,
  });
  const created = await admin.graphql(create, {
    input: { recordType: "task", type: "TEXT", label: "Customer" },
  });
  expect(await created.json()).toMatchObject({
    data: { customFields: { create: { field: { id: "custom.customer" }, error: null } } },
  });

  const saved = await assignee.browser.graphql(updateTaskFields, {
    input: { id, fields: [{ fieldId: "custom.customer", valueJson: "Acme" }] },
  });
  const line = { changes: [{ field: "fields.custom.customer", oldValue: null, newValue: "Acme" }] };
  expect(await saved.json()).toEqual({
    data: {
      tasks: {
        updateFields: {
          task: { id, fields: [{ field: { id: "custom.customer" }, valueJson: "Acme" }] },
          historyLine: line,
          error: null,
        },
      },
    },
  });

  await admin.graphql(update, { input: { id: "custom.customer", active: false } });

  const read = await assignee.browser.graphql(readTask, { id });
  expect(await read.json()).toEqual({
    data: { task: { fields: [], history: { edges: [{ node: line }] } } },
  });
});

test("an admin lists record types, then creates, updates and deletes a field", async ({ env }) => {
  const admin = await signInAdmin(env);

  const records = await admin.graphql(`{
    customFieldRecords { recordType label module hasList builtInFields { name label } }
  }`);
  expect(await records.json()).toMatchObject({
    data: {
      customFieldRecords: expect.arrayContaining([
        expect.objectContaining({
          recordType: "employee",
          label: "People",
          module: "broccoli",
          hasList: true,
          builtInFields: expect.arrayContaining([
            { name: "firstName", label: "First name" },
          ]) as unknown,
        }),
        expect.objectContaining({ recordType: "task", label: "Tasks", module: "broccoli" }),
      ]) as unknown,
    },
  });

  const created = await admin.graphql(create, {
    input: { recordType: "employee", type: "TEXT", label: "Badge colour" },
  });
  expect(await created.json()).toMatchObject({
    data: {
      customFields: {
        create: { field: { id: "custom.badgeColour", inList: false }, error: null },
      },
    },
  });

  const updated = await admin.graphql(update, {
    input: { id: "custom.badgeColour", label: "Badge color", inList: true },
  });
  expect(await updated.json()).toMatchObject({
    data: {
      customFields: {
        update: {
          field: { id: "custom.badgeColour", label: "Badge color", inList: true },
          error: null,
        },
      },
    },
  });

  const deleted = await admin.graphql(remove, { input: { id: "custom.badgeColour" } });
  expect(await deleted.json()).toEqual({
    data: { customFields: { delete: { deletedId: "custom.badgeColour", error: null } } },
  });
  const fields = await admin.graphql(`{ customFieldRecords { recordType fields { id } } }`);
  expect(await fields.json()).toMatchObject({
    data: {
      customFieldRecords: expect.arrayContaining([
        {
          recordType: "employee",
          fields: expensesFields,
        },
      ]) as unknown,
    },
  });
});

test("an admin adds a sensitive field to people and is refused one on tasks", async ({ env }) => {
  const admin = await signInAdmin(env);

  const created = await admin.graphql(create, {
    input: { recordType: "employee", type: "TEXT", label: "Salary band", sensitive: true },
  });
  expect(await created.json()).toMatchObject({
    data: { customFields: { create: { field: { id: "custom.salaryBand" }, error: null } } },
  });

  const records = await admin.graphql(`{
    customFieldRecords { recordType permissionObject fields { id sensitive } }
  }`);
  expect(await records.json()).toMatchObject({
    data: {
      customFieldRecords: expect.arrayContaining([
        {
          recordType: "employee",
          permissionObject: "employee",
          fields: expect.arrayContaining([{ id: "custom.salaryBand", sensitive: true }]) as unknown,
        },
        { recordType: "task", permissionObject: null, fields: [] },
      ]) as unknown,
    },
  });

  const refused = await admin.graphql(create, {
    input: { recordType: "task", type: "TEXT", label: "Customer", sensitive: true },
  });
  expect(await refused.json()).toMatchObject({
    data: { customFields: { create: { field: null, error: { fields: [sensitiveNotAllowed] } } } },
  });
});

test.for(["customFieldRecords", "create", "update", "delete"])(
  "refuses %s to an employee",
  async (operation, { env }) => {
    await env.seed.owner();
    const { browser } = await signInEmployee(env, "Morgan");
    const requests: Record<string, [string, Record<string, unknown>]> = {
      customFieldRecords: [`{ customFieldRecords { recordType } }`, {}],
      create: [create, { input: tShirtSize }],
      update: [update, { input: { id: "custom.x", label: "X" } }],
      delete: [remove, { input: { id: "custom.x" } }],
    };

    const response = await browser.graphql(...requests[operation]!);

    expect(await response.json()).toMatchObject({
      data: null,
      errors: [{ extensions: { code: "FORBIDDEN" } }],
    });
  },
);

test("refuses an admin acting as an employee", async ({ env }) => {
  const admin = await signInAdmin(env);
  const { id } = await env.seed.employee({ firstName: "Morgan" });
  const acting = await admin.post("/api/auth/act-as", { employeeId: id });
  expect(acting.status).toBe(200);

  const records = await admin.graphql(`{ customFieldRecords { recordType } }`);
  const created = await admin.graphql(create, { input: tShirtSize });

  expect(await records.json()).toMatchObject({
    data: null,
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });
  expect(await created.json()).toMatchObject({
    data: null,
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });
});

test("tells an admin a module field changes only in its module", async ({ env }) => {
  await env.restart({ modules: [...optionalModules({ timeOff: true }), exampleFieldsModule()] });
  const admin = await signInAdmin(env);

  const response = await admin.graphql(update, {
    input: { id: "example.territory", label: "Region" },
  });

  expect(await response.json()).toEqual({
    data: {
      customFields: {
        update: {
          field: null,
          error: {
            __typename: "NotFoundError",
            message: "Module example adds this field; change it in its module.",
          },
        },
      },
    },
  });
});

const fieldSelection = `field { id module label type position inList active addedInSettings options { id label active } }
    error { __typename ... on Error { message } ... on InvalidInputError { fields { field code } } }`;

const create = `mutation Create($input: CustomFieldCreateInput!) {
  customFields { create(input: $input) { ${fieldSelection} } }
}`;

const update = `mutation Update($input: CustomFieldUpdateInput!) {
  customFields { update(input: $input) { ${fieldSelection} } }
}`;

const remove = `mutation Delete($input: CustomFieldDeleteInput!) {
  customFields { delete(input: $input) {
    deletedId
    error { __typename ... on Error { message } }
  } }
}`;

const updateEmployee = `mutation UpdateEmployee($input: EmployeeUpdateInput!) {
  employees { update(input: $input) {
    employee { id }
    historyLine { changes { field newValue newLabel } }
    error { __typename }
  } }
}`;

const readEmployee = `query Employee($id: ID!) {
  employee(id: $id) {
    fields { field { id } }
    history { edges { node { changes { field newValue newLabel } } } }
  }
}`;

const updateTaskFields = `mutation UpdateTaskFields($input: TaskUpdateFieldsInput!) {
  tasks { updateFields(input: $input) {
    task { id fields { field { id } valueJson } }
    historyLine { changes { field oldValue newValue } }
    error { __typename }
  } }
}`;

const readTask = `query Task($id: ID!) {
  task(id: $id) {
    fields { field { id } }
    history { edges { node { changes { field oldValue newValue } } } }
  }
}`;

const sensitiveNotAllowed = { field: "sensitive", code: "not_allowed" };

const tShirtSize = {
  recordType: "employee",
  type: "CHOICE",
  label: "T-shirt size",
  inList: true,
  options: [{ label: "S" }, { label: "M" }, { label: "L" }],
};

async function signInAdmin(env: TestEnv): Promise<Browser> {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Avery", ["ADMIN"]);
  return browser;
}
