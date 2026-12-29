import type { Orm } from "@getbroccoli/sdk/db";

import {
  actingAs,
  ADMIN,
  assembleProfiles,
  expect,
  permissionProfileService,
  readProfileDefinitions,
  signedIn,
  test,
} from "#test/support";

const FINANCE_KEY = "example.FINANCE";

const BANK_ALL = {
  key: "example.bank_account.read.all",
  object: "bank_account",
  actions: ["read"],
  scope: "all",
};

const BANK_SELF = {
  key: "example.bank_account.read.self",
  object: "bank_account",
  actions: ["read"],
  scope: "self",
};

const OWN_JOB = {
  key: "example.job.read.all",
  object: "example.job",
  actions: ["read"],
  scope: "all",
};

test("lists a module profile's core grants and none on other profiles", async ({ orm, seed }) => {
  const { key: customKey } = await seed.permissionProfile();
  const service = serviceWithFinance(orm);

  const profiles = await service.readProfiles(ADMIN);
  const finance = profiles.find(({ key }) => key === FINANCE_KEY)!;

  expect(finance.coreGrants).toEqual([BANK_ALL]);
  expect(finance.grants).toContainEqual(BANK_ALL);
  expect(profiles.find(({ key }) => key === "EMPLOYEE")?.coreGrants).toEqual([]);
  expect(profiles.find(({ key }) => key === customKey)?.coreGrants).toEqual([]);
});

test("removes a core grant and revokes it from the profile definitions", async ({ orm }) => {
  const profiles = financeDefinitions();
  const service = permissionProfileService(orm, { profiles });
  const finance = (await service.readProfiles(ADMIN)).find(({ key }) => key === FINANCE_KEY)!;

  const removed = await service.removeProfileCoreGrant(ADMIN, {
    key: FINANCE_KEY,
    updatedAt: finance.updatedAt,
    grantKey: BANK_ALL.key,
  });

  expect(removed).toMatchObject({ coreGrants: [], grants: [] });
  const reread = (await service.readProfiles(ADMIN)).find(({ key }) => key === FINANCE_KEY)!;
  expect(reread).toEqual(removed);
  const definitions = await readProfileDefinitions(orm, profiles);
  expect(
    (definitions[FINANCE_KEY]?.grants ?? []).filter(({ object }) => object === "bank_account"),
  ).toEqual([]);
});

test("keeps a removed core grant off after module updates and applies a new core grant", async ({
  orm,
}) => {
  const profiles = financeDefinitions();
  const service = permissionProfileService(orm, { profiles });
  const finance = (await service.readProfiles(ADMIN)).find(({ key }) => key === FINANCE_KEY)!;
  await service.removeProfileCoreGrant(ADMIN, {
    key: FINANCE_KEY,
    updatedAt: finance.updatedAt,
    grantKey: BANK_ALL.key,
  });

  const updatedProfiles = financeDefinitions({ coreGrants: [BANK_ALL, BANK_SELF] });
  const definitions = await readProfileDefinitions(orm, updatedProfiles);
  const keys = (definitions[FINANCE_KEY]?.grants ?? []).map(({ key }) => key);

  expect(keys).not.toContain(BANK_ALL.key);
  expect(keys).toContain(BANK_SELF.key);
});

test("records a core grant removal in history and skips a repeated removal", async ({ orm }) => {
  const service = serviceWithFinance(orm);
  const finance = (await service.readProfiles(ADMIN)).find(({ key }) => key === FINANCE_KEY)!;
  const removed = await service.removeProfileCoreGrant(ADMIN, {
    key: FINANCE_KEY,
    updatedAt: finance.updatedAt,
    grantKey: BANK_ALL.key,
  });

  const { edges } = await service.readProfileHistory(ADMIN, { key: FINANCE_KEY });
  expect(edges).toHaveLength(1);
  expect(edges[0]?.node).toMatchObject({ operation: "UPDATED" });
  expect(edges[0]?.node.changes).toHaveLength(1);
  expect(edges[0]?.node.changes).toContainEqual({
    field: "grants",
    oldValue: expect.stringContaining("View bank_account (all)") as string,
    newValue: expect.not.stringContaining("View bank_account (all)") as string,
  });

  const repeated = await service.removeProfileCoreGrant(ADMIN, {
    key: FINANCE_KEY,
    updatedAt: removed.updatedAt,
    grantKey: BANK_ALL.key,
  });

  expect(repeated).toEqual(removed);
  expect((await service.readProfileHistory(ADMIN, { key: FINANCE_KEY })).edges).toHaveLength(1);
});

test("refuses a stale core grant removal and keeps the remaining grant", async ({ orm }) => {
  const service = serviceWithFinance(orm, { coreGrants: [BANK_ALL, BANK_SELF] });
  const finance = (await service.readProfiles(ADMIN)).find(({ key }) => key === FINANCE_KEY)!;
  await service.removeProfileCoreGrant(ADMIN, {
    key: FINANCE_KEY,
    updatedAt: finance.updatedAt,
    grantKey: BANK_ALL.key,
  });

  await expect(
    service.removeProfileCoreGrant(ADMIN, {
      key: FINANCE_KEY,
      updatedAt: "1970-01-01T00:00:00.000Z",
      grantKey: BANK_SELF.key,
    }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Someone changed this profile; reload to see their changes",
  });

  const after = (await service.readProfiles(ADMIN)).find(({ key }) => key === FINANCE_KEY)!;
  expect(after.coreGrants.map(({ key }) => key)).toContain(BANK_SELF.key);
});

test.for(["EMPLOYEE", "custom.00000000-0000-4000-8000-000000000000"] as const)(
  "refuses removing a core grant from non-module profile %s",
  async (key, { orm }) => {
    const service = serviceWithFinance(orm);
    const before = await service.readProfiles(ADMIN);

    await expect(
      service.removeProfileCoreGrant(ADMIN, {
        key,
        updatedAt: "1970-01-01T00:00:00.000Z",
        grantKey: BANK_ALL.key,
      }),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "key", code: "not_allowed" }],
    });

    expect(await service.readProfiles(ADMIN)).toEqual(before);
  },
);

test("refuses removing a module profile's own grant", async ({ orm }) => {
  const service = permissionProfileService(orm, {
    profiles: financeDefinitions({ objects: ["example.job"], grants: [OWN_JOB] }),
  });
  const before = await service.readProfiles(ADMIN);
  const finance = before.find(({ key }) => key === FINANCE_KEY)!;

  await expect(
    service.removeProfileCoreGrant(ADMIN, {
      key: FINANCE_KEY,
      updatedAt: finance.updatedAt,
      grantKey: OWN_JOB.key,
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "grantKey", code: "not_allowed" }],
  });

  expect(await service.readProfiles(ADMIN)).toEqual(before);
});

test.for(["without MANAGE_PERMISSIONS", "acting as an admin"] as const)(
  "refuses removing a core grant for someone %s",
  async (caller, { orm, seed }) => {
    const service = serviceWithFinance(orm);
    const { id: employeeId } = await seed.employee();
    const before = await service.readProfiles(ADMIN);
    const finance = before.find(({ key }) => key === FINANCE_KEY)!;
    const ctx =
      caller === "without MANAGE_PERMISSIONS"
        ? signedIn(orm, { employeeId, profiles: ["EMPLOYEE"] })
        : actingAs(orm, { actor: ADMIN, employeeId, profiles: ["ADMIN"] });

    await expect(
      service.removeProfileCoreGrant(ctx, {
        key: FINANCE_KEY,
        updatedAt: finance.updatedAt,
        grantKey: BANK_ALL.key,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect(await service.readProfiles(ADMIN)).toEqual(before);
  },
);

interface FinanceOptions {
  objects?: readonly string[];
  grants?: readonly unknown[];
  coreGrants?: readonly unknown[];
}

function serviceWithFinance(orm: Orm, options: FinanceOptions = {}) {
  return permissionProfileService(orm, { profiles: financeDefinitions(options) });
}

function financeDefinitions({
  objects = [],
  grants = [],
  coreGrants = [BANK_ALL],
}: FinanceOptions = {}) {
  return assembleProfiles(
    [
      {
        id: "example",
        objects,
        permissions: {
          profiles: [
            {
              key: FINANCE_KEY,
              label: "Finance",
              description: "Reads everyone's bank details.",
              grants,
              coreGrants,
            },
          ],
        },
      },
    ],
    [],
  );
}
