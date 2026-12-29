import { type Browser, expect, test } from "#test/support";

const PROFILE_FIELDS = `key label description builtIn active updatedAt grants { key object actions scope fields sensitiveFields }`;

const CREATE_PROFILE = `mutation CreateProfile($input: PermissionProfileCreateInput!) { permissions { createProfile(input: $input) { profile { ${PROFILE_FIELDS} } error { __typename } } } }`;

const SAVE_PROFILE = `
  mutation SaveProfile($input: PermissionProfileSaveInput!) {
    permissions { saveProfile(input: $input) { profile { ${PROFILE_FIELDS} } error { __typename } } }
  }
`;

const PERMISSION_PROFILES_QUERY = `
  query PermissionProfiles {
    permissionProfiles { profiles { ${PROFILE_FIELDS} id peopleCount operations } objects { object actions } }
  }
`;

const MODULE_PROFILES = `{ moduleProfiles { id label description } }`;

const PROFILE_GRANT_WIRE_QUERY = `query PermissionProfiles { permissionProfiles { profiles { id key updatedAt grants { object actions scope fields fieldsWildcard onlyRecords hasOnlyRecords } } } }`;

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

test("keeps malformed stored grant restrictions and literal wildcard fields through saveProfile", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();
  const { key } = await env.seed.permissionProfile({
    label: "Legacy",
    grants: [
      {
        object: "document",
        actions: ["read"],
        scope: "all",
        onlyRecords: null as unknown as undefined,
      },
      { object: "employee", actions: ["update"], scope: "all", fields: ["*"] },
      { object: "employee", actions: ["read"], scope: "all" },
    ],
  });

  const profiles = await readWireProfiles(owner);
  const legacy = profileOf(profiles, key);
  expect(grantOf(legacy, "document", ["read"])).toMatchObject({
    onlyRecords: null,
    hasOnlyRecords: true,
  });
  expect(grantOf(legacy, "employee", ["update"])).toMatchObject({
    fields: ["*"],
    fieldsWildcard: false,
  });
  expect(grantOf(legacy, "employee", ["read"])).toMatchObject({ hasOnlyRecords: false });
  const admin = profileOf(profiles, "ADMIN");
  expect(
    admin.grants.find(({ object, actions }) => object === "employee" && actions.includes("act_as")),
  ).toMatchObject({ fields: ["*"], fieldsWildcard: true });

  const saved = await owner.graphql(SAVE_PROFILE, {
    input: {
      key,
      updatedAt: legacy.updatedAt,
      label: "Legacy",
      grants: [
        { object: "document", actions: ["read"], scope: "all", onlyRecords: null },
        {
          object: "employee",
          actions: ["update"],
          scope: "all",
          fields: ["*"],
          fieldsWildcard: false,
        },
        { object: "employee", actions: ["read"], scope: "all" },
      ],
    },
  });
  expect(await saved.json()).toMatchObject({
    data: { permissions: { saveProfile: { profile: { key }, error: null } } },
  });

  const after = profileOf(await readWireProfiles(owner), key);
  expect(grantOf(after, "document", ["read"])).toMatchObject({
    onlyRecords: null,
    hasOnlyRecords: true,
  });
  expect(grantOf(after, "employee", ["update"])).toMatchObject({
    fields: ["*"],
    fieldsWildcard: false,
  });
  expect(after.grants).toHaveLength(3);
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

async function readWireProfiles(browser: Browser): Promise<WireProfile[]> {
  const response = await browser.graphql(PROFILE_GRANT_WIRE_QUERY);
  const { data } = (await response.json()) as {
    data: { permissionProfiles: { profiles: WireProfile[] } };
  };
  return data.permissionProfiles.profiles;
}

function profileOf(profiles: WireProfile[], key: string): WireProfile {
  const profile = profiles.find((one) => one.key === key);
  if (!profile) throw new Error(`No permission profile ${key}`);
  return profile;
}

function grantOf(profile: WireProfile, object: string, actions: string[]): WireGrant {
  const grant = profile.grants.find(
    (one) => one.object === object && one.actions.join(",") === actions.join(","),
  );
  if (!grant) throw new Error(`No ${object} grant on ${profile.key}`);
  return grant;
}

type WireGrant = {
  object: string;
  actions: string[];
  scope: string;
  fields: string[] | null;
  fieldsWildcard: boolean;
  onlyRecords: unknown;
  hasOnlyRecords: boolean;
};

type WireProfile = {
  key: string;
  updatedAt: string;
  grants: WireGrant[];
};
