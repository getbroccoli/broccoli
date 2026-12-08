import { onTestFinished } from "vitest";

import {
  EXAMPLE_NATIONAL_INSURANCE,
  exampleFieldsModule,
  expect,
  optionalModules,
  signInEmployee,
  test,
  TestEnv,
} from "#test/support";

test("permissionProfiles lists the NI field as sensitive among employee's fields", async () => {
  const env = await startWithNationalInsurance();
  const { browser: owner } = await env.signInAsOwner();

  const response = await owner.graphql(
    `{ permissionProfiles { objects { object fields { name label sensitive } } } }`,
  );

  const body = (await response.json()) as {
    data: { permissionProfiles: { objects: { object: string; fields: unknown[] }[] } };
  };
  const employee = body.data.permissionProfiles.objects.find(({ object }) => object === "employee");
  expect(employee?.fields).toContainEqual({
    name: NI,
    label: "National Insurance number",
    sensitive: true,
  });
  expect(employee?.fields).toContainEqual({ name: "jobTitle", label: null, sensitive: false });
});

test("giving field-limited HR to Ana lets her change Carl's job title and NI but not his department", async () => {
  const env = await startWithNationalInsurance();
  const { browser: owner } = await env.signInAsOwner();
  const grants = [
    { object: "employee", actions: ["read"], scope: "all_reports", sensitiveFields: [NI] },
    {
      object: "employee",
      actions: ["read", "update"],
      scope: "all_reports",
      fields: ["jobTitle", "locationId"],
      sensitiveFields: [NI],
    },
  ];
  const created = await owner.graphql(CREATE_PROFILE, { input: { label: "HR", grants } });
  const createdBody = (await created.json()) as {
    data: { permissions: { createProfile: { profile: { key: string } } } };
  };
  expect(createdBody).toMatchObject({
    data: { permissions: { createProfile: { profile: { grants }, error: null } } },
  });
  const { key } = createdBody.data.permissions.createProfile.profile;
  const ana = await signInEmployee(env, "Ana");
  const ben = await env.seed.employee({ firstName: "Ben" });
  const carl = await env.seed.employee({ firstName: "Carl" });
  await env.seed.manager(ben.id, ana.id);
  await env.seed.manager(carl.id, ben.id);
  const sales = await env.seed.department("Sales");
  await owner.graphql(SET_PERMISSION_PROFILES, { input: { id: ana.id, profiles: [key] } });

  const changed = await ana.browser.graphql(UPDATE_EMPLOYEE, {
    input: { id: carl.id, jobTitle: "Lead", fields: [{ fieldId: NI, valueJson: "QQ123456C" }] },
  });
  expect(await changed.json()).toMatchObject({
    data: {
      employees: {
        update: {
          employee: {
            jobTitle: "Lead",
            fields: expect.arrayContaining([
              { field: { id: NI }, valueJson: "QQ123456C" },
            ]) as unknown,
          },
          error: null,
        },
      },
    },
  });

  const refused = await ana.browser.graphql(UPDATE_EMPLOYEE, {
    input: { id: carl.id, departmentId: sales.id },
  });
  expect(await refused.json()).toMatchObject({
    errors: [
      {
        extensions: {
          code: "FORBIDDEN",
          fieldErrors: [{ field: "departmentId", code: "not_allowed" }],
        },
      },
    ],
  });
});

test("refuses saving email on Self as a field error and stores nothing", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();

  const response = await owner.graphql(CREATE_PROFILE, {
    input: {
      label: "HR",
      grants: [{ object: "employee", actions: ["update"], scope: "self", fields: ["email"] }],
    },
  });

  expect(await response.json()).toMatchObject({
    data: {
      permissions: {
        createProfile: {
          profile: null,
          error: {
            __typename: "InvalidInputError",
            fields: [{ field: "grants.0.fields", code: "not_allowed" }],
          },
        },
      },
    },
  });
  const listed = await owner.graphql(PROFILE_LABELS);
  const listedBody = (await listed.json()) as {
    data: { permissionProfiles: { profiles: { label: string }[] } };
  };
  expect(listedBody.data.permissionProfiles.profiles.map(({ label }) => label)).not.toContain("HR");
});

test("refuses a mixed wildcard field list as a field error and stores nothing", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();

  const response = await owner.graphql(CREATE_PROFILE, {
    input: {
      label: "HR",
      grants: [
        {
          object: "employee",
          actions: ["update"],
          scope: "all_reports",
          fields: ["jobTitle", "*"],
        },
      ],
    },
  });

  expect.soft(await response.json()).toMatchObject({
    data: {
      permissions: {
        createProfile: {
          profile: null,
          error: {
            __typename: "InvalidInputError",
            fields: [{ field: "grants.0.fields", code: "invalid" }],
          },
        },
      },
    },
  });
  const listed = await owner.graphql(PROFILE_LABELS);
  const listedBody = (await listed.json()) as {
    data: { permissionProfiles: { profiles: { label: string }[] } };
  };
  expect(listedBody.data.permissionProfiles.profiles.map(({ label }) => label)).not.toContain("HR");
});

test("an employee saving a profile with sensitive fields is refused FORBIDDEN", async ({ env }) => {
  await env.seed.owner();
  const { key } = await env.seed.permissionProfile();
  const employee = await signInEmployee(env, "Ana");

  const response = await employee.browser.graphql(SAVE_PROFILE, {
    input: {
      key,
      updatedAt: "2026-12-08T00:00:00.000Z",
      label: "HR",
      grants: [
        {
          object: "employee",
          actions: ["read"],
          scope: "all",
          sensitiveFields: ["example.salary"],
        },
      ],
    },
  });

  expect(await response.json()).toMatchObject({ errors: [{ extensions: { code: "FORBIDDEN" } }] });
});

const NI = EXAMPLE_NATIONAL_INSURANCE.id;

const UPDATE_EMPLOYEE = `
  mutation UpdateEmployee($input: EmployeeUpdateInput!) {
    employees { update(input: $input) {
      employee { id jobTitle fields { field { id } valueJson } }
      error { __typename }
    } }
  }
`;

async function startWithNationalInsurance() {
  const env = await TestEnv.start({
    modules: [
      ...optionalModules({ timeOff: true }),
      exampleFieldsModule([EXAMPLE_NATIONAL_INSURANCE]),
    ],
  });
  onTestFinished(() => env.stop());
  return env;
}

const CREATE_PROFILE = `
  mutation CreateProfile($input: PermissionProfileCreateInput!) {
    permissions { createProfile(input: $input) {
      profile { key grants { object actions scope fields sensitiveFields } }
      error { __typename ... on InvalidInputError { fields { field code } } }
    } }
  }
`;

const SAVE_PROFILE = `
  mutation SaveProfile($input: PermissionProfileSaveInput!) {
    permissions { saveProfile(input: $input) { profile { key } error { __typename } } }
  }
`;

const SET_PERMISSION_PROFILES = `
  mutation SetPermissionProfiles($input: EmployeeSetPermissionProfilesInput!) {
    employees { setPermissionProfiles(input: $input) { employee { permissionProfiles } error { __typename } } }
  }
`;

const PROFILE_LABELS = `{ permissionProfiles { profiles { label } } }`;
