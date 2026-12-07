import { expect, signInEmployee, test } from "#test/support";

const PROFILE_FIELDS = `
  key label description builtIn active updatedAt
  grants { key object actions scope fields sensitiveFields }
`;

test("an owner creates and saves a profile that permissionProfiles lists with its grants", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();

  const createdBody = await (
    await owner.graphql(
      `mutation { permissions { createProfile(input: { label: "HR" }) { profile { ${PROFILE_FIELDS} } error { __typename } } } }`,
    )
  ).json();
  expect(createdBody.data.permissions.createProfile).toMatchObject({
    profile: {
      key: expect.stringMatching(/^custom\./),
      label: "HR",
      description: null,
      builtIn: false,
      active: true,
      grants: [],
    },
    error: null,
  });
  const { profile } = createdBody.data.permissions.createProfile;

  await owner.graphql(
    `mutation { permissions { saveProfile(input: ${JSON.stringify({
      key: profile.key,
      updatedAt: profile.updatedAt,
      label: "HR",
      grants: [
        { object: "employee", actions: ["read"], scope: "all" },
        { object: "employee", actions: ["update"], scope: "direct_reports", fields: ["*"] },
        { object: "employee", actions: ["delete"], scope: "direct_reports" },
      ],
    })}) { profile { key } error { __typename } } } }`,
  );

  const listed = await owner.graphql(`{ permissionProfiles { profiles { ${PROFILE_FIELDS} } } }`);
  const { profiles } = (await listed.json()).data.permissionProfiles;
  const hr = profiles.find(({ key }: { key: string }) => key === profile.key);
  expect(hr).toMatchObject({
    key: profile.key,
    label: "HR",
    builtIn: false,
    active: true,
  });
  expect(hr.grants).toHaveLength(3);
  expect(hr.grants[0]).toMatchObject({ object: "employee", actions: ["read"], scope: "all" });
  expect(hr.grants[1]).toMatchObject({
    object: "employee",
    actions: ["update"],
    scope: "direct_reports",
    fields: ["*"],
  });
  expect(hr.grants[2]).toMatchObject({
    object: "employee",
    actions: ["delete"],
    scope: "direct_reports",
  });
  for (const grant of hr.grants) {
    expect(grant.key).toMatch(/^custom\./);
  }
});

test("an employee creating a profile is refused FORBIDDEN", async ({ env }) => {
  await env.seed.owner();
  const employee = await signInEmployee(env, "Ana");

  const response = await employee.browser.graphql(
    `mutation { permissions { createProfile(input: { label: "HR" }) { profile { key } error { __typename } } } }`,
  );

  expect(await response.json()).toMatchObject({ errors: [{ extensions: { code: "FORBIDDEN" } }] });
});

test("me.operations lists MANAGE_PERMISSIONS for the owner and not for an employee", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();
  const employee = await signInEmployee(env, "Ana");

  const ownerMe = await owner.graphql("{ me { operations } }");
  expect((await ownerMe.json()).data.me.operations).toContain("MANAGE_PERMISSIONS");

  const employeeMe = await employee.browser.graphql("{ me { operations } }");
  expect((await employeeMe.json()).data.me.operations).not.toContain("MANAGE_PERMISSIONS");
});

test("giving HR to Ana lets her delete her direct report Ben but not Carl", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();

  const created = await owner.graphql(
    `mutation { permissions { createProfile(input: { label: "HR" }) { profile { key updatedAt } error { __typename } } } }`,
  );
  const { profile } = (await created.json()).data.permissions.createProfile;
  const saved = await owner.graphql(
    `mutation { permissions { saveProfile(input: ${JSON.stringify({
      key: profile.key,
      updatedAt: profile.updatedAt,
      label: "HR",
      grants: [
        { object: "employee", actions: ["read"], scope: "all" },
        { object: "employee", actions: ["update"], scope: "direct_reports", fields: ["*"] },
        { object: "employee", actions: ["delete"], scope: "direct_reports" },
      ],
    })}) { profile { key } error { __typename } } } }`,
  );
  expect((await saved.json()).data.permissions.saveProfile).toMatchObject({ error: null });

  const ana = await signInEmployee(env, "Ana");
  const ben = await env.seed.employee({ firstName: "Ben" });
  const carl = await env.seed.employee({ firstName: "Carl" });
  const dan = await signInEmployee(env, "Dan");
  await env.seed.manager(ben.id, ana.id);

  const gave = await owner.graphql(
    `mutation { employees { setPermissionProfiles(input: ${JSON.stringify({
      id: ana.id,
      profiles: [profile.key],
    })}) { employee { permissionProfiles } error { __typename } } } }`,
  );
  expect((await gave.json()).data.employees.setPermissionProfiles).toMatchObject({
    employee: { permissionProfiles: ["EMPLOYEE", profile.key] },
    error: null,
  });

  const danDeletesBen = await dan.browser.graphql(
    `mutation { employees { delete(input: ${JSON.stringify({ id: ben.id })}) { deletedEmployeeId error { __typename } } } }`,
  );
  expect(await danDeletesBen.json()).toMatchObject({
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });

  const deleteBen = await ana.browser.graphql(
    `mutation { employees { delete(input: ${JSON.stringify({ id: ben.id })}) { deletedEmployeeId error { __typename } } } }`,
  );
  expect((await deleteBen.json()).data.employees.delete).toMatchObject({
    deletedEmployeeId: ben.id,
    error: null,
  });

  const deleteCarl = await ana.browser.graphql(
    `mutation { employees { delete(input: ${JSON.stringify({ id: carl.id })}) { deletedEmployeeId error { __typename } } } }`,
  );
  expect(await deleteCarl.json()).toMatchObject({
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });
});

test("moduleProfiles lists a stored custom profile with its label", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();

  const createdBody = await (
    await owner.graphql(
      `mutation { permissions { createProfile(input: { label: "HR" }) { profile { key } error { __typename } } } }`,
    )
  ).json();
  const { profile } = createdBody.data.permissions.createProfile;

  const listed = await owner.graphql("{ moduleProfiles { id label description } }");
  expect((await listed.json()).data.moduleProfiles).toContainEqual({
    id: profile.key,
    label: "HR",
    description: "",
  });
});
