import { onTestFinished } from "vitest";
import { seedItem } from "@getbroccoli/module-example/testing";

import {
  connectDatabase,
  copyInvite,
  createLogger,
  expect,
  exampleTest,
  signInEmployee,
  test,
  TEST_OWNER,
} from "#test/support";

exampleTest(
  "a signed-in employee sees the profiles the loaded modules declare",
  async ({ env }) => {
    await env.seed.owner();
    const ana = await signInEmployee(env, "Ana");

    const response = await ana.browser.graphql("{ moduleProfiles { id label description } }");

    expect(await response.json()).toEqual({
      data: {
        moduleProfiles: [
          {
            id: "expenses.FINANCE",
            label: "Finance",
            description: "Pays expense claims, undoes a payment and sends expenses back.",
          },
          {
            id: "inventory.MANAGER",
            label: "Inventory manager",
            description: "Keeps the catalogue: adds, changes and deletes assets and models.",
          },
          {
            id: "acme.example.COORDINATOR",
            label: "Coordinator",
            description: "Views and updates shared items across assignees.",
          },
          {
            id: "acme.example.ASSET_MANAGER",
            label: "Asset manager",
            description: "Adds and renames assets.",
          },
          {
            id: "acme.example.ITEM_OWNER",
            label: "Item owner",
            description:
              "Creates items for themselves and edits items assigned to them. Deletes their own unshared items.",
          },
          {
            id: "acme.example.FINANCE",
            label: "Finance",
            description: "Reads everyone's bank details.",
          },
        ],
      },
    });
  },
);

exampleTest(
  "giving an employee the Coordinator profile lets them see everyone's items",
  async ({ env }) => {
    const { browser: owner } = await env.signInAsOwner();
    const ana = await signInEmployee(env, "Ana");
    const other = await env.seed.employee();
    const db = connectDatabase(env.db.url, createLogger("silent"));
    onTestFinished(() => db.close());
    const date = "2026-12-04";
    const ownItem = await seedItem(db.orm, { reference: "I-1", date, assigneeId: ana.id });
    const otherItem = await seedItem(db.orm, { reference: "I-2", date, assigneeId: other.id });

    const assigned = await owner.graphql(
      `mutation($input: EmployeeSetPermissionProfilesInput!) {
    employees { setPermissionProfiles(input: $input) { employee { permissionProfiles } error { __typename } } }
  }`,
      { input: { id: ana.id, profiles: ["acme.example.COORDINATOR"] } },
    );
    expect(await assigned.json()).toEqual({
      data: {
        employees: {
          setPermissionProfiles: {
            employee: { permissionProfiles: ["EMPLOYEE", "acme.example.COORDINATOR"] },
            error: null,
          },
        },
      },
    });

    const response = await ana.browser.graphql(`{
    me { permissionProfiles }
    recordTypes { recordType titleField fields { name label } }
    records(recordType: "acme.example.Item") { edges { node { id } } }
  }`);
    expect(await response.json()).toEqual({
      data: {
        me: { permissionProfiles: ["EMPLOYEE", "acme.example.COORDINATOR"] },
        recordTypes: expect.arrayContaining([
          {
            recordType: "acme.example.Asset",
            titleField: "name",
            fields: [
              { name: "name", label: "Name" },
              { name: "pointsDone", label: "Points done" },
              { name: "pointsTotal", label: "Points" },
            ],
          },
        ]) as unknown,
        records: { edges: [{ node: { id: ownItem } }, { node: { id: otherItem } }] },
      },
    });
  },
);

exampleTest(
  "accepting a Coordinator invite gives the signed-in user that profile",
  async ({ env }) => {
    const { browser: owner } = await env.signInAsOwner();
    await env.seed.setupStep("done");
    const employee = await env.seed.employee();
    const token = await copyInvite(owner, employee.id, ["acme.example.COORDINATOR"]);
    const browser = env.browser();

    const accepted = await browser.post("/api/auth/invite/accept", {
      token,
      password: TEST_OWNER.password,
    });

    expect(accepted.status).toBe(200);
    expect(await (await browser.graphql("{ me { permissionProfiles } }")).json()).toEqual({
      data: { me: { permissionProfiles: ["EMPLOYEE", "acme.example.COORDINATOR"] } },
    });
  },
);

test("with the example module absent a signed-in Coordinator sees only the EMPLOYEE permission profile and the built-in module profiles", async ({
  env,
}) => {
  await env.seed.owner();
  const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);

  const response = await ana.browser.graphql("{ me { permissionProfiles } moduleProfiles { id } }");

  expect(await response.json()).toEqual({
    data: {
      me: { permissionProfiles: ["EMPLOYEE"] },
      moduleProfiles: [{ id: "expenses.FINANCE" }, { id: "inventory.MANAGER" }],
    },
  });
});

exampleTest("removing a module profile's core grant revokes it", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();

  const listed = await owner.graphql(
    `{ permissionProfiles { profiles { key updatedAt coreGrants { key object actions scope } grants { key } } } }`,
  );
  const { data } = (await listed.json()) as {
    data: {
      permissionProfiles: {
        profiles: {
          key: string;
          updatedAt: string;
          coreGrants: { key: string; object: string; actions: string[]; scope: string }[];
          grants: { key: string }[];
        }[];
      };
    };
  };
  const finance = data.permissionProfiles.profiles.find(
    ({ key }) => key === "acme.example.FINANCE",
  )!;
  expect(finance.coreGrants).toContainEqual({
    key: "acme.example.bank_account.read.all",
    object: "bank_account",
    actions: ["read"],
    scope: "all",
  });

  const removed = await owner.graphql(
    `mutation RemoveProfileCoreGrant($input: PermissionProfileCoreGrantRemoveInput!) {
      permissions {
        removeProfileCoreGrant(input: $input) {
          profile { key coreGrants { key } grants { key } }
          error { __typename }
        }
      }
    }`,
    {
      input: {
        key: "acme.example.FINANCE",
        updatedAt: finance.updatedAt,
        grantKey: "acme.example.bank_account.read.all",
      },
    },
  );
  const result = (await removed.json()) as {
    data: {
      permissions: {
        removeProfileCoreGrant: {
          profile: { key: string; coreGrants: { key: string }[]; grants: { key: string }[] };
          error: { __typename: string } | null;
        };
      };
    };
  };
  expect(result).toMatchObject({
    data: {
      permissions: {
        removeProfileCoreGrant: {
          profile: { key: "acme.example.FINANCE", coreGrants: [] },
          error: null,
        },
      },
    },
  });
  expect(
    result.data.permissions.removeProfileCoreGrant.profile.grants.map(({ key }) => key),
  ).not.toContain("acme.example.bank_account.read.all");
});
