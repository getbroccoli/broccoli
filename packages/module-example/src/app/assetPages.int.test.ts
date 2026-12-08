import { z } from "zod";
import type { Orm } from "@broccoli/sdk/db";
import {
  PERMISSION_PROFILES,
  PrincipalSecurityContext,
  type SecurityContext,
} from "@broccoli/sdk/security";

import {
  actingAs,
  checkAppPages,
  createAppPageService,
  createEventBus,
  createLogger,
  createRecordPortService,
  employeesHandle,
  exampleModule,
  expect,
  recordsHandle,
  seedAsset,
  seedItem,
  signedIn,
  test,
  transactor,
  type TestSeed,
} from "#test/support";
import { assetRepository, exampleAssets } from "../db";

const RENAME = "acme.example.renameAsset";

test("an asset manager renames an asset and gets its new name back", async ({ orm, seed }) => {
  const { service, as } = assetPages(orm, seed);
  const assetId = await seedAsset(orm, { name: "Van 1" });

  const result = await service.call(await as("acme.example.ASSET_MANAGER"), {
    action: RENAME,
    values: { assetId, name: " Van 2 " },
  });

  expect(result).toEqual({ name: "Van 2" });
  expect(await names(orm, assetId)).toEqual(["Van 2"]);
});

test("an asset manager adds an asset", async ({ orm, seed }) => {
  const { service, as } = assetPages(orm, seed);

  const result = await service.call(await as("acme.example.ASSET_MANAGER"), {
    action: "acme.example.addAsset",
    values: { name: "Crane" },
  });

  expect(result).toEqual({ name: "Crane" });
});

test("a taken name is a conflict", async ({ orm, seed }) => {
  const { service, as } = assetPages(orm, seed);
  const assetId = await seedAsset(orm, { name: "Van 1" });
  await seedAsset(orm, { name: "Van 2" });

  await expect(
    service.call(await as("acme.example.ASSET_MANAGER"), {
      action: RENAME,
      values: { assetId, name: "Van 2" },
    }),
  ).rejects.toMatchObject({ code: "CONFLICT", message: "An asset with this name already exists." });
});

test("a coordinator, who reads assets, may not rename one", async ({ orm, seed }) => {
  const { service, as } = assetPages(orm, seed);
  const assetId = await seedAsset(orm, { name: "Van 1" });

  await expect(
    service.call(await as("acme.example.COORDINATOR"), {
      action: RENAME,
      values: { assetId, name: "Van 2" },
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN", message: "You can't change assets." });
  expect(await names(orm, assetId)).toEqual(["Van 1"]);
});

test.for([{ action: "acme.example.addAsset" }, { action: RENAME, renames: true }])(
  "$action refuses a grant on the person's own record, which reaches no asset",
  async ({ action, renames }, { orm, seed }) => {
    const { service } = assetPages(orm, seed);
    const assetId = await seedAsset(orm, { name: "Van 1" });
    const own = signedIn(orm, {
      employeeId: (await seed.employee()).id,
      grants: [
        {
          key: "acme.example.asset.manage.self",
          object: "acme.example.asset",
          actions: ["read", "update", "create"],
          scope: "self",
        },
      ],
    });

    await expect(
      service.call(own, { action, values: { ...(renames && { assetId }), name: "Van 2" } }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await names(orm, assetId)).toEqual(["Van 1"]);
  },
);

test.for([
  { reason: "an empty name", values: { name: "" } },
  { reason: "a name of 10,000 characters", values: { name: "x".repeat(10_000) } },
  { reason: "an extra key", values: { name: "Van 2", colour: "red" } },
  { reason: "a null name", values: { name: null } },
])("refuses $reason as invalid input", async ({ values }, { orm, seed }) => {
  const { service, as } = assetPages(orm, seed);
  const assetId = await seedAsset(orm, { name: "Van 1" });

  await expect(
    service.call(await as("acme.example.ASSET_MANAGER"), {
      action: RENAME,
      values: { assetId, ...values },
    }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

test("refuses values over 64 KB as invalid input", async ({ orm, seed }) => {
  const { service, as } = assetPages(orm, seed);

  await expect(
    service.call(await as("acme.example.ASSET_MANAGER"), {
      action: RENAME,
      values: { name: "x".repeat(70_000) },
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "valuesJson", code: "too_large" }],
  });
});

test.for(["acme.example.deleteAsset", "acme.other.renameAsset", "toString"])(
  "refuses action %s, which no module registers, as not found",
  async (action, { orm, seed }) => {
    const { service, as } = assetPages(orm, seed);

    await expect(
      service.call(await as("acme.example.ASSET_MANAGER"), { action, values: {} }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "This action doesn't exist." });
  },
);

test("refuses the setup holder, who is no signed-in person", async ({ orm, seed }) => {
  const { service } = assetPages(orm, seed);

  await expect(
    service.call(PrincipalSecurityContext.setupHolder(), {
      action: "acme.example.addAsset",
      values: { name: "Van 2" },
    }),
  ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  expect(await orm.select().from(exampleAssets)).toEqual([]);
});

test("refuses an agent without write scope", async ({ orm, seed }) => {
  const { service, grantsOf } = assetPages(orm, seed);
  const agent = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: grantsOf("acme.example.ASSET_MANAGER"),
    agentConnection: { id: "connection", scopes: ["broccoli:read"] },
  });
  const assetId = await seedAsset(orm, { name: "Van 1" });

  await expect(
    service.call(agent, { action: RENAME, values: { assetId, name: "Van 2" } }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(await names(orm, assetId)).toEqual(["Van 1"]);
});

test("runs as the acted employee, with their rights", async ({ orm, seed }) => {
  const { service, profiles } = assetPages(orm, seed);
  const owner = signedIn(orm, { employeeId: (await seed.employee()).id, profiles: ["OWNER"] });
  const coordinator = actingAs(orm, {
    actor: owner,
    employeeId: (await seed.employee()).id,
    profiles: ["acme.example.COORDINATOR"],
    definitions: profiles,
  });
  const assetId = await seedAsset(orm, { name: "Van 1" });

  await expect(
    service.call(coordinator, { action: RENAME, values: { assetId, name: "Van 2" } }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

test("rolls back what an action wrote before it threw or returned a bad result", async ({
  orm,
  seed,
}) => {
  const writeThen = (finish: () => Promise<unknown>) => ({
    params: z.strictObject({ name: z.string() }),
    run: async (
      _ctx: SecurityContext,
      tx: Parameters<typeof assetRepository>[0],
      { name }: { name: string },
    ) => {
      await assetRepository(tx).insert(name);
      return (await finish()) as never;
    },
  });
  const { service, as } = assetPages(orm, seed, {
    "acme.example.addAsset": writeThen(() => Promise.reject(new Error("broken"))),
    "acme.example.renameAsset": writeThen(() => Promise.resolve({ name: "x".repeat(201) })),
  });
  const manager = await as("acme.example.ASSET_MANAGER");

  await expect(
    service.call(manager, { action: "acme.example.addAsset", values: { name: "Crane" } }),
  ).rejects.toThrow("broken");
  await expect(service.call(manager, { action: RENAME, values: { name: "Van" } })).rejects.toThrow(
    "Page action acme.example.renameAsset returned a result that has value name that is no text of at most 200 characters, number, boolean or null.",
  );
  expect(await orm.select().from(exampleAssets)).toEqual([]);
});

test("opens an asset's page by its name, with the route's record and the viewer", async ({
  orm,
  seed,
}) => {
  const { service, as } = assetPages(orm, seed);
  const assetId = await seedAsset(orm, { name: "Van 1" });
  const viewer = await as("acme.example.COORDINATOR");

  const page = await service.open(viewer, "/assets/Van%201");

  expect(page).toMatchObject({
    address: "/assets/Van%201",
    moduleId: "acme.example",
    state: { me: viewer.user!.employeeId, route: { asset: { id: assetId, title: "Van 1" } } },
  });
});

test("opens the static page over the asset named like it", async ({ orm, seed }) => {
  const { service, as } = assetPages(orm, seed);
  await seedAsset(orm, { name: "new" });

  const page = await service.open(await as("acme.example.COORDINATOR"), "/assets/new");

  expect(page?.state.route).toEqual({});
});

test("opens nothing for an asset the viewer may not read", async ({ orm, seed }) => {
  const { service, as } = assetPages(orm, seed);
  await seedAsset(orm, { name: "Van 1" });

  expect(await service.open(await as("EMPLOYEE"), "/assets/Van%201")).toBeNull();
});

test("opens nothing for a missing asset or an unknown address", async ({ orm, seed }) => {
  const { service, as } = assetPages(orm, seed);
  const viewer = await as("acme.example.COORDINATOR");

  expect(await service.open(viewer, "/assets/Van%201")).toBeNull();
  expect(await service.open(viewer, "/nowhere")).toBeNull();
  expect(await service.open(viewer, "/assets/Van%00")).toBeNull();
});

test("opens nothing when two items share the reference", async ({ orm, seed }) => {
  const { service, as } = assetPages(orm, seed);
  const employeeId = (await seed.employee()).id;
  const item = {
    reference: "I-1",
    date: "2026-12-08",
    assigneeId: employeeId,
    coordinatorId: employeeId,
    assetId: null,
  };
  await seedItem(orm, item);
  await seedItem(orm, item);

  expect(await service.open(await as("acme.example.COORDINATOR"), "/items/I-1")).toBeNull();
});

test.for([
  { profile: "acme.example.ASSET_MANAGER", canCreate: true },
  { profile: "acme.example.COORDINATOR", canCreate: false },
])("$profile may create assets: $canCreate", async ({ profile, canCreate }, { orm, seed }) => {
  const { ports, as } = assetPages(orm, seed);

  const types = await ports.listRecordTypes(await as(profile));

  expect(types.find(({ recordType }) => recordType === "acme.example.Asset")).toMatchObject({
    canCreate,
  });
});

test("an employee, who reads only their own items, may create none", async ({ orm, seed }) => {
  const { ports, as } = assetPages(orm, seed);

  const types = await ports.listRecordTypes(await as("EMPLOYEE"));

  expect(types).toMatchObject([{ recordType: "acme.example.Item", canCreate: false }]);
});

async function names(orm: Orm, id: string) {
  return (await assetRepository(orm).findByIds([id])).map(({ name }) => name);
}

function assetPages(
  orm: Orm,
  seed: TestSeed,
  pageActions?: Parameters<typeof createAppPageService>[0]["actions"],
) {
  const module = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const actions = pageActions ?? module.pageActions;
  const pages = checkAppPages([
    { id: "acme.example", dependsOn: [], ...module, pageActions: actions },
  ]);
  const logger = createLogger("silent");
  const ports = createRecordPortService(module.recordTypes);
  const service = createAppPageService({
    pages,
    actions,
    records: ports,
    transact: transactor(orm, createEventBus(logger)),
    logger,
  });
  const grantsOf = (key: string) =>
    module.permissions.profiles!.find((profile) => profile.key === key)!.grants;
  const as = async (profile: string) =>
    signedIn(orm, {
      employeeId: (await seed.employee()).id,
      grants: profile === "EMPLOYEE" ? module.permissions.grants!.EMPLOYEE! : grantsOf(profile),
    });
  const profiles = {
    ...PERMISSION_PROFILES,
    ...Object.fromEntries(
      module.permissions.profiles!.map(({ key, grants }) => [
        key,
        { builtIn: false, grants, operations: [] },
      ]),
    ),
  };
  return { service, ports, as, grantsOf, profiles };
}
