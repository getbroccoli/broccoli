import { expect, signInEmployee, test } from "#test/support";

const CREATE_PROFILE = `
  mutation CreateProfile($input: PermissionProfileCreateInput!) {
    permissions { createProfile(input: $input) { profile { key updatedAt } error { __typename } } }
  }
`;

const SAVE_PROFILE_OPERATIONS = `
  mutation SaveProfile($input: PermissionProfileSaveInput!) {
    permissions { saveProfile(input: $input) { profile { key operations codeOperations } error { __typename } } }
  }
`;

const SET_PERMISSION_PROFILES = `
  mutation SetPermissionProfiles($input: EmployeeSetPermissionProfilesInput!) {
    employees { setPermissionProfiles(input: $input) { employee { permissionProfiles } error { __typename } } }
  }
`;

const ME_OPERATIONS = `{ me { operations } }`;

test("me.operations lists the terms and time off operations for the owner", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();

  const me = await owner.graphql(ME_OPERATIONS);

  expect(await me.json()).toMatchObject({
    data: {
      me: {
        operations: expect.arrayContaining([
          "employees.MANAGE_TERMS",
          "timeOff.MANAGE_SETTINGS",
        ]) as unknown,
      },
    },
  });
});

test("saving a profile's operations returns them", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();
  const created = await owner.graphql(CREATE_PROFILE, { input: { label: "HR" } });
  const createdBody = (await created.json()) as {
    data: { permissions: { createProfile: { profile: { key: string; updatedAt: string } } } };
  };
  const { profile } = createdBody.data.permissions.createProfile;

  const saved = await owner.graphql(SAVE_PROFILE_OPERATIONS, {
    input: {
      key: profile.key,
      updatedAt: profile.updatedAt,
      label: "HR",
      operations: ["timeOff.MANAGE_SETTINGS"],
    },
  });

  expect(await saved.json()).toEqual({
    data: {
      permissions: {
        saveProfile: {
          profile: {
            key: profile.key,
            operations: ["timeOff.MANAGE_SETTINGS"],
            codeOperations: [],
          },
          error: null,
        },
      },
    },
  });
});

test("me.operations lists only the time off operation for a holder of a profile giving it", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();
  const created = await owner.graphql(CREATE_PROFILE, {
    input: { label: "Time off coordinator", operations: ["timeOff.MANAGE_SETTINGS"] },
  });
  const createdBody = (await created.json()) as {
    data: { permissions: { createProfile: { profile: { key: string } } } };
  };
  const ana = await signInEmployee(env, "Ana");
  await owner.graphql(SET_PERMISSION_PROFILES, {
    input: { id: ana.id, profiles: [createdBody.data.permissions.createProfile.profile.key] },
  });

  const me = await ana.browser.graphql(ME_OPERATIONS);

  expect(await me.json()).toEqual({ data: { me: { operations: ["timeOff.MANAGE_SETTINGS"] } } });
});
