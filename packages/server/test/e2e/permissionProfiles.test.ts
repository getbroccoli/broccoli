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

const PERMISSION_PROFILES_QUERY = `
  query PermissionProfiles {
    permissionProfiles { profiles { ${PROFILE_FIELDS} id peopleCount operations } objects { object actions } }
  }
`;

const ME_OPERATIONS = `{ me { operations } }`;

const MODULE_PROFILES = `{ moduleProfiles { id label description } }`;

test("an owner creates a profile that permissionProfiles lists with its grants", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();
  const grants = [
    { object: "employee", actions: ["read"], scope: "all" },
    { object: "employee", actions: ["update"], scope: "direct_reports", fields: ["*"] },
    { object: "employee", actions: ["delete"], scope: "direct_reports" },
  ];

  const created = await owner.graphql(CREATE_PROFILE, {
    input: { label: "HR", description: "People team", grants },
  });
  const createdBody = (await created.json()) as {
    data: {
      permissions: {
        createProfile: {
          profile: { key: string };
          error: null;
        };
      };
    };
  };
  expect(createdBody).toMatchObject({
    data: {
      permissions: {
        createProfile: {
          profile: {
            key: expect.stringMatching(/^custom\./) as unknown,
            label: "HR",
            description: "People team",
            builtIn: false,
            active: true,
            grants,
          },
          error: null,
        },
      },
    },
  });
  const { profile } = createdBody.data.permissions.createProfile;

  const listed = await owner.graphql(PERMISSION_PROFILES_QUERY);
  const listedBody = (await listed.json()) as {
    data: {
      permissionProfiles: {
        profiles: {
          key: string;
          grants: { key: string }[];
        }[];
      };
    };
  };
  expect(listedBody).toHaveProperty(
    "data.permissionProfiles.profiles",
    expect.arrayContaining([
      expect.objectContaining({ key: "OWNER", id: "OWNER", peopleCount: 1 }),
    ]),
  );
  const hr = listedBody.data.permissionProfiles.profiles.find(({ key }) => key === profile.key)!;
  expect(hr).toMatchObject({
    key: profile.key,
    id: profile.key,
    peopleCount: 0,
    operations: [],
    label: "HR",
    description: "People team",
    builtIn: false,
    active: true,
    grants,
  });
  for (const grant of hr.grants) {
    expect(grant.key).toMatch(/^custom\./);
  }
});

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

test("moduleProfiles lists a stored custom profile with its label", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();

  const created = await owner.graphql(CREATE_PROFILE, { input: { label: "HR" } });
  const createdBody = (await created.json()) as {
    data: { permissions: { createProfile: { profile: { key: string } } } };
  };
  const { profile } = createdBody.data.permissions.createProfile;

  const listed = await owner.graphql(MODULE_PROFILES);
  expect(await listed.json()).toMatchObject({
    data: {
      moduleProfiles: expect.arrayContaining([
        { id: profile.key, label: "HR", description: "" },
      ]) as unknown,
    },
  });
});

test("duplicating HR returns HR copy in the mutation payload", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const { key } = await env.seed.permissionProfile();

  const response = await browser.graphql(
    `mutation DuplicateProfile($key: ID!) {
      permissions { duplicateProfile(input: { key: $key }) {
        profile { id key label }
        error { __typename }
      } }
    }`,
    { key },
  );

  const body = (await response.json()) as {
    data: { permissions: { duplicateProfile: { profile: { id: string; key: string } } } };
  };
  expect(body).toHaveProperty("data.permissions.duplicateProfile", {
    profile: {
      id: expect.stringMatching(/^custom\./) as string,
      key: expect.any(String) as string,
      label: "HR copy",
    },
    error: null,
  });
  const { profile } = body.data.permissions.duplicateProfile;
  expect(profile.id).toBe(profile.key);
  expect(profile.id).not.toBe(key);
});

test("deleting a held profile returns a typed conflict", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const { key } = await env.seed.permissionProfile();
  const ana = await env.seed.user({ email: "ana@example.com", permissionProfiles: [key] });
  await env.seed.employee({ userId: ana.id });

  const response = await browser.graphql(DELETE_PROFILE, { key });

  expect(await response.json()).toHaveProperty("data.permissions.deleteProfile", {
    deletedProfileId: null,
    error: { __typename: "ConflictError", message: "Remove it from 1 person first" },
  });
});

test("deleting an unused profile returns its deleted id", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const { key } = await env.seed.permissionProfile();

  const response = await browser.graphql(DELETE_PROFILE, { key });

  expect(await response.json()).toMatchObject({
    data: { permissions: { deleteProfile: { deletedProfileId: key, error: null } } },
  });
});

test("profile history resolves the renamed profile and its change details", async ({ env }) => {
  const { browser, user } = await env.signInAsOwner();
  const created = await browser.graphql(CREATE_PROFILE, {
    input: { label: "HR", grants: [{ object: "employee", actions: ["read"], scope: "all" }] },
  });
  const body = (await created.json()) as {
    data: { permissions: { createProfile: { profile: { key: string; updatedAt: string } } } };
  };
  const { key, updatedAt } = body.data.permissions.createProfile.profile;

  const saved = await browser.graphql(SAVE_PROFILE, {
    input: { key, updatedAt, label: "People ops" },
  });

  expect(await saved.json()).toMatchObject({
    data: { permissions: { saveProfile: { profile: { key, label: "People ops" }, error: null } } },
  });

  const response = await browser.graphql(
    `query ProfileHistory($id: ID!) {
      recordHistory(recordType: "PERMISSION_PROFILE", recordId: $id, first: 1) {
        edges { node { record { __typename ... on PermissionProfile { id label grants { object } peopleCount operations } } operation occurredAt author { kind userId email } changes { field oldValue newValue } } }
      }
    }`,
    { id: key },
  );
  const history: unknown = await response.json();
  expect(history).not.toHaveProperty("errors");
  expect(history).toHaveProperty("data.recordHistory.edges.0.node", {
    record: {
      __typename: "PermissionProfile",
      id: key,
      label: "People ops",
      grants: [{ object: "employee" }],
      peopleCount: 0,
      operations: [],
    },
    operation: "UPDATED",
    occurredAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/) as string,
    author: { kind: "SIGNED_IN_USER", userId: user.id, email: user.email },
    changes: [{ field: "label", oldValue: "HR", newValue: "People ops" }],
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

const CHANGE_PERMISSION_PROFILES = `
  mutation ChangePermissionProfiles($input: EmployeeChangePermissionProfilesInput!) {
    employees {
      changePermissionProfiles(input: $input) {
        employees { id permissionProfiles }
        historyLines { id }
        skipped { employee { id } reason }
        error { __typename }
      }
    }
  }
`;

const PROFILE_HOLDERS = `
  query ProfileHolders($key: ID!) {
    employees(filter: { permissionProfile: $key }, first: 50) {
      edges { node { id permissionProfileGiven(profile: $key) { occurredAt author { kind userId } } } }
    }
  }
`;

const EMPLOYEE_PROFILES = `
  query EmployeeProfiles($id: ID!) { employee(id: $id) { permissionProfiles } }
`;

test("an owner gives HR to Ana and Priya at once and HR's holders name the owner as giver", async ({
  env,
}) => {
  const { browser: owner, user } = await env.signInAsOwner();
  const created = await owner.graphql(CREATE_PROFILE, { input: { label: "HR" } });
  const createdBody = (await created.json()) as {
    data: { permissions: { createProfile: { profile: { key: string } } } };
  };
  const { key } = createdBody.data.permissions.createProfile.profile;
  const anaUser = await env.seed.user({ email: "ana@example.com" });
  const ana = await env.seed.employee({ firstName: "Ana", userId: anaUser.id });
  const priyaUser = await env.seed.user({ email: "priya@example.com" });
  const priya = await env.seed.employee({ firstName: "Priya", userId: priyaUser.id });

  const gave = await owner.graphql(CHANGE_PERMISSION_PROFILES, {
    input: { employeeIds: [ana.id, priya.id], give: [key], remove: [] },
  });
  expect(await gave.json()).toMatchObject({
    data: {
      employees: {
        changePermissionProfiles: {
          employees: expect.arrayContaining([
            { id: ana.id, permissionProfiles: ["EMPLOYEE", key] },
            { id: priya.id, permissionProfiles: ["EMPLOYEE", key] },
          ]) as unknown,
          historyLines: [
            { id: expect.any(String) as unknown },
            { id: expect.any(String) as unknown },
          ],
          skipped: [],
          error: null,
        },
      },
    },
  });

  const holders = await owner.graphql(PROFILE_HOLDERS, { key });
  const holdersBody = (await holders.json()) as {
    data: {
      employees: {
        edges: {
          node: { id: string; permissionProfileGiven: { author: { userId: string } } | null };
        }[];
      };
    };
  };
  const nodes = holdersBody.data.employees.edges.map(({ node }) => node);
  expect(nodes.map(({ id }) => id).sort()).toEqual([ana.id, priya.id].sort());
  for (const node of nodes) {
    expect(node.permissionProfileGiven).toMatchObject({
      occurredAt: expect.any(String) as unknown,
      author: { kind: "SIGNED_IN_USER", userId: user.id },
    });
  }
});

test("an employee changing permission profiles is refused FORBIDDEN and nothing changes", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();
  const ana = await signInEmployee(env, "Ana");
  const priya = await signInEmployee(env, "Priya");

  const response = await ana.browser.graphql(CHANGE_PERMISSION_PROFILES, {
    input: { employeeIds: [priya.id], give: ["ADMIN"], remove: [] },
  });

  expect(await response.json()).toMatchObject({ errors: [{ extensions: { code: "FORBIDDEN" } }] });
  const profiles = await owner.graphql(EMPLOYEE_PROFILES, { id: priya.id });
  expect(await profiles.json()).toMatchObject({
    data: { employee: { permissionProfiles: ["EMPLOYEE"] } },
  });
});
