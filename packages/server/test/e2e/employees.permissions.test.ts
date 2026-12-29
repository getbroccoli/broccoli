import { expect, signInEmployee, TEST_OWNER, test, type TestEnv } from "#test/support";

test("sets a joined employee's permission profiles through the API with its history line", async ({
  env,
}) => {
  const { browser } = await env.signInAsOwner();
  const user = await env.seed.user({ email: "anna@example.com" });
  const employee = await env.seed.employee({ userId: user.id });

  const response = await browser.graphql(
    `
    mutation SetPermissionProfiles($input: EmployeeSetPermissionProfilesInput!) {
      employees { setPermissionProfiles(input: $input) {
        employee { id permissionProfiles }
        historyLine { id changes { field oldValue newValue } }
        error { __typename ... on Error { message } }
      } }
    }
  `,
    { input: { id: employee.id, profiles: ["ADMIN"] } },
  );

  expect(await response.json()).toEqual({
    data: {
      employees: {
        setPermissionProfiles: {
          employee: { id: employee.id, permissionProfiles: ["EMPLOYEE", "ADMIN"] },
          historyLine: {
            id: expect.any(String) as unknown,
            changes: [
              { field: "permissionProfiles", oldValue: "EMPLOYEE", newValue: "EMPLOYEE, ADMIN" },
            ],
          },
          error: null,
        },
      },
    },
  });
});

test("refuses assigning OWNER through the permission profiles mutation", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const user = await env.seed.user({ email: "anna@example.com" });
  const employee = await env.seed.employee({ userId: user.id });

  const response = await browser.graphql(
    `
    mutation SetPermissionProfiles($input: EmployeeSetPermissionProfilesInput!) {
      employees { setPermissionProfiles(input: $input) {
        employee { id }
        error { __typename ... on Error { message } ... on InvalidInputError { fields { field code } } }
      } }
    }
  `,
    { input: { id: employee.id, profiles: ["OWNER"] } },
  );

  expect(await response.json()).toEqual({
    data: {
      employees: {
        setPermissionProfiles: {
          employee: null,
          error: {
            __typename: "InvalidInputError",
            message: "The input is invalid.",
            fields: [{ field: "profiles", code: "not_assignable" }],
          },
        },
      },
    },
  });
});

test("returns every editable field and deletion access to the owner", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const employee = await env.seed.employee();

  const response = await browser.graphql(
    `
    query Employee($id: ID!) {
      employee(id: $id) { id access { canUpdate canDelete editableFields } }
    }
  `,
    { id: employee.id },
  );

  expect(await response.json()).toEqual({
    data: {
      employee: {
        id: employee.id,
        access: {
          canUpdate: true,
          canDelete: true,
          editableFields: [
            "firstName",
            "lastName",
            "email",
            "jobTitle",
            "locationId",
            "departmentId",
            "startDate",
            "endDate",
            "managerId",
            "avatar",
            "expenses.supplierCode",
            "expenses.payrollNumber",
          ],
        },
      },
    },
  });
});

test.for([
  { reader: "Sam", endDate: "2027-06-30" },
  { reader: "a colleague", endDate: null },
])("returns Sam's end date to $reader as $endDate", async ({ reader, endDate }, { env }) => {
  const { browser: owner } = await env.signInAsOwner();
  const sam = await signInEmployee(env, "Sam");
  const viewer = reader === "Sam" ? sam : await signInEmployee(env, "Ana");
  const saved = await owner.graphql(
    `mutation($input: EmployeeUpdateInput!) {
      employees { update(input: $input) { employee { endDate } } }
    }`,
    { input: { id: sam.id, endDate: "2027-06-30" } },
  );
  expect(await saved.json()).toMatchObject({
    data: { employees: { update: { employee: { endDate: "2027-06-30" } } } },
  });

  const response = await viewer.browser.graphql(
    `query Employee($id: ID!) { employee(id: $id) { id endDate } }`,
    { id: sam.id },
  );

  expect(await response.json()).toEqual({ data: { employee: { id: sam.id, endDate } } });
});

test("returns an employee's own writable fields and permission profiles", async ({ env }) => {
  await env.seed.owner();
  const credentials = { email: "anna@example.com", password: TEST_OWNER.password };
  const user = await env.seed.user(credentials);
  const employee = await env.seed.employee({ userId: user.id });
  const { browser } = await env.signIn(credentials);

  const response = await browser.graphql(
    `
    query Employee($id: ID!) {
      employee(id: $id) { id permissionProfiles access { canUpdate canDelete editableFields } }
    }
  `,
    { id: employee.id },
  );

  expect(await response.json()).toEqual({
    data: {
      employee: {
        id: employee.id,
        permissionProfiles: ["EMPLOYEE"],
        access: {
          canUpdate: true,
          canDelete: false,
          editableFields: ["firstName", "lastName", "avatar"],
        },
      },
    },
  });
});

test("returns each listed employee's writable fields for the signed-in employee", async ({
  env,
}) => {
  await env.seed.owner();
  const credentials = { email: "anna@example.com", password: TEST_OWNER.password };
  const user = await env.seed.user(credentials);
  const anna = await env.seed.employee({ firstName: "Anna", userId: user.id });
  const ben = await env.seed.employee({ firstName: "Ben" });
  const coworker = await env.seed.employee({ firstName: "Carl" });
  await env.seed.manager(ben.id, anna.id);
  const { browser } = await env.signIn(credentials);

  const response = await browser.graphql(`
    query Employees {
      employees { edges { node { id access { canUpdate editableFields } } } }
    }
  `);

  expect(await response.json()).toEqual({
    data: {
      employees: {
        edges: [
          {
            node: {
              id: anna.id,
              access: {
                canUpdate: true,
                editableFields: ["firstName", "lastName", "avatar"],
              },
            },
          },
          {
            node: {
              id: ben.id,
              access: {
                canUpdate: true,
                editableFields: ["firstName", "lastName", "jobTitle", "avatar"],
              },
            },
          },
          {
            node: {
              id: coworker.id,
              access: { canUpdate: false, editableFields: [] },
            },
          },
        ],
      },
    },
  });
});

test.for([
  { profile: "EMPLOYEE", own: "ALLOWED_WITH_APPROVAL", other: "NOT_ALLOWED" },
  { profile: "ADMIN", own: "ALLOWED", other: "ALLOWED" },
] as const)(
  "returns each listed employee's create permits to the $profile caller",
  async ({ profile, own, other }, { env }) => {
    await env.seed.owner();
    const credentials = { email: "anna@example.com", password: TEST_OWNER.password };
    const user = await env.seed.user({
      ...credentials,
      permissionProfiles: profile === "ADMIN" ? ["ADMIN"] : [],
    });
    const employee = await env.seed.employee({ firstName: "Anna", userId: user.id });
    const colleague = await env.seed.employee({ firstName: "Ben" });
    const { browser } = await env.signIn(credentials);

    const response = await browser.graphql(`
    query Employees {
      employees { edges { node {
        id
        timeOff: canCreate(recordType: "TIME_OFF")
        task: canCreate(recordType: "TASK")
      } } }
    }
  `);

    expect(await response.json()).toEqual({
      data: {
        employees: {
          edges: [
            { node: { id: employee.id, timeOff: own, task: "NOT_ALLOWED" } },
            { node: { id: colleague.id, timeOff: other, task: "NOT_ALLOWED" } },
          ],
        },
      },
    });
  },
);

test("refuses an employee updating a coworker's job title through GraphQL", async ({ env }) => {
  await env.seed.owner();
  const credentials = { email: "anna@example.com", password: TEST_OWNER.password };
  const user = await env.seed.user(credentials);
  await env.seed.employee({ userId: user.id });
  const coworker = await env.seed.employee();
  const { browser } = await env.signIn(credentials);

  const response = await browser.graphql(
    `
    mutation UpdateEmployee($input: EmployeeUpdateInput!) {
      employees { update(input: $input) {
        employee { id }
        error { __typename ... on Error { message } }
      } }
    }
  `,
    { input: { id: coworker.id, jobTitle: "Lead" } },
  );

  expect(await response.json()).toMatchObject({
    errors: [
      {
        message: "You are not allowed to do this.",
        extensions: { code: "FORBIDDEN" },
      },
    ],
  });
});

test("returns a person's permission test to an admin", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const { ana, key } = await seedAnaWithHr(env);
  const ben = await env.seed.employee({ firstName: "Ben" });
  await env.seed.manager(ben.id, ana.id);

  const response = await browser.graphql(PERMISSION_TEST, { id: ana.id });

  expect(await response.json()).toEqual({
    data: {
      employee: {
        id: ana.id,
        permissionTest: {
          profiles: ["EMPLOYEE", key],
          joined: true,
          reach: [
            { scope: "self", people: 1 },
            { scope: "direct_reports", people: 1 },
            { scope: "all_reports", people: 1 },
            { scope: "managers", people: 0 },
            { scope: "all", people: 2 },
          ],
        },
      },
    },
  });
});

test("returns no permission test to a caller without Manage permissions", async ({ env }) => {
  await env.seed.owner();
  const { ana, credentials } = await seedAnaWithHr(env);
  const { browser } = await env.signIn(credentials);

  const response = await browser.graphql(PERMISSION_TEST, { id: ana.id });

  expect(await response.json()).toEqual({
    data: { employee: { id: ana.id, permissionTest: null } },
  });
});

test("returns no permission test while an admin acts as someone", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  // The owner may act only as a person holding no profile the owner lacks.
  const { ana } = await seedAna(env);
  const acting = await browser.post("/api/auth/act-as", { employeeId: ana.id });
  expect(acting.status).toBe(200);

  const response = await browser.graphql(PERMISSION_TEST, { id: ana.id });

  expect(await response.json()).toEqual({
    data: { employee: { id: ana.id, permissionTest: null } },
  });
});

const PERMISSION_TEST = `query Employee($id: ID!) {
  employee(id: $id) { id permissionTest { profiles joined reach { scope people } } }
}`;

async function seedAna(env: TestEnv, permissionProfiles: string[] = []) {
  const credentials = { email: "ana@example.com", password: TEST_OWNER.password };
  const user = await env.seed.user({ ...credentials, permissionProfiles });
  const ana = await env.seed.employee({ firstName: "Ana", userId: user.id });
  return { ana, credentials };
}

async function seedAnaWithHr(env: TestEnv) {
  const { key } = await env.seed.permissionProfile({ label: "HR" });
  return { ...(await seedAna(env, [key])), key };
}
