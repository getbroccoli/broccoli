import { expect, signInEmployee, test } from "#test/support";

const PROFILE_FIELDS = `
  key label description builtIn active updatedAt
  grants { key object actions scope fields sensitiveFields }
`;

const CREATE_PROFILE = `
  mutation CreateProfile($input: PermissionProfileCreateInput!) {
    permissions { createProfile(input: $input) { profile { ${PROFILE_FIELDS} } error { __typename } } }
  }
`;

const SAVE_PROFILE = `
  mutation SaveProfile($input: PermissionProfileSaveInput!) {
    permissions { saveProfile(input: $input) { profile { ${PROFILE_FIELDS} } error { __typename } } }
  }
`;

const SET_PERMISSION_PROFILES = `
  mutation SetPermissionProfiles($input: EmployeeSetPermissionProfilesInput!) {
    employees { setPermissionProfiles(input: $input) { employee { permissionProfiles } error { __typename } } }
  }
`;

const DELETE_EMPLOYEE = `mutation DeleteEmployee($input: EmployeeDeleteInput!) {
  employees { delete(input: $input) { deletedEmployeeId error { __typename } } }
}`;

const ME_OPERATIONS = `{ me { operations } }`;

const DELETE_PROFILE = `
  mutation DeleteProfile($key: ID!) {
    permissions {
      deleteProfile(input: { key: $key }) {
        deletedProfileId
        error { __typename ... on ConflictError { message } }
      }
    }
  }
`;

test("an employee creating a profile is refused FORBIDDEN", async ({ env }) => {
  await env.seed.owner();
  const employee = await signInEmployee(env, "Ana");

  const response = await employee.browser.graphql(CREATE_PROFILE, { input: { label: "HR" } });

  expect(await response.json()).toMatchObject({ errors: [{ extensions: { code: "FORBIDDEN" } }] });
});

test("me.operations lists MANAGE_PERMISSIONS for the owner and not for an employee", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();
  const employee = await signInEmployee(env, "Ana");

  const ownerMe = await owner.graphql(ME_OPERATIONS);
  expect(await ownerMe.json()).toMatchObject({
    data: { me: { operations: expect.arrayContaining(["MANAGE_PERMISSIONS"]) as unknown } },
  });

  const employeeMe = await employee.browser.graphql(ME_OPERATIONS);
  const employeeMeBody = (await employeeMe.json()) as { data: { me: { operations: string[] } } };
  expect(employeeMeBody.data.me.operations).not.toContain("MANAGE_PERMISSIONS");
});

test("giving HR to Ana lets her delete her direct report Ben but not Carl", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();

  const created = await owner.graphql(CREATE_PROFILE, { input: { label: "HR" } });
  const createdBody = (await created.json()) as {
    data: { permissions: { createProfile: { profile: { key: string; updatedAt: string } } } };
  };
  const { profile } = createdBody.data.permissions.createProfile;

  const saved = await owner.graphql(SAVE_PROFILE, {
    input: {
      key: profile.key,
      updatedAt: profile.updatedAt,
      label: "HR",
      grants: [
        { object: "employee", actions: ["read"], scope: "all" },
        { object: "employee", actions: ["update"], scope: "direct_reports", fields: ["*"] },
        { object: "employee", actions: ["delete"], scope: "direct_reports" },
      ],
    },
  });
  expect(await saved.json()).toMatchObject({
    data: { permissions: { saveProfile: { profile: { key: profile.key }, error: null } } },
  });

  const ana = await signInEmployee(env, "Ana");
  const ben = await env.seed.employee({ firstName: "Ben" });
  const carl = await env.seed.employee({ firstName: "Carl" });
  const dan = await signInEmployee(env, "Dan");
  await env.seed.manager(ben.id, ana.id);

  const gave = await owner.graphql(SET_PERMISSION_PROFILES, {
    input: { id: ana.id, profiles: [profile.key] },
  });
  expect(await gave.json()).toMatchObject({
    data: {
      employees: {
        setPermissionProfiles: {
          employee: { permissionProfiles: ["EMPLOYEE", profile.key] },
          error: null,
        },
      },
    },
  });

  const danDeletesBen = await dan.browser.graphql(DELETE_EMPLOYEE, { input: { id: ben.id } });
  expect(await danDeletesBen.json()).toMatchObject({
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });

  const deleteBen = await ana.browser.graphql(DELETE_EMPLOYEE, { input: { id: ben.id } });
  expect(await deleteBen.json()).toMatchObject({
    data: { employees: { delete: { deletedEmployeeId: ben.id, error: null } } },
  });

  const deleteCarl = await ana.browser.graphql(DELETE_EMPLOYEE, { input: { id: carl.id } });
  expect(await deleteCarl.json()).toMatchObject({
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });
});

test("refuses the profiles query for an employee without MANAGE_PERMISSIONS", async ({ env }) => {
  const ana = await signInEmployee(env, "Ana");

  const response = await ana.browser.graphql(`{ permissionProfiles { profiles { peopleCount } } }`);

  expect(await response.json()).toMatchObject({ errors: [{ extensions: { code: "FORBIDDEN" } }] });
});

test("refuses deleting a profile for an employee without MANAGE_PERMISSIONS", async ({ env }) => {
  const ana = await signInEmployee(env, "Ana");
  const { key } = await env.seed.permissionProfile();

  const response = await ana.browser.graphql(DELETE_PROFILE, { key });

  expect(await response.json()).toMatchObject({ errors: [{ extensions: { code: "FORBIDDEN" } }] });
});
