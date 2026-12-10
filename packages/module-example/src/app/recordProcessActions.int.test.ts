import type { Orm } from "@getbroccoli/sdk/db";
import {
  PERMISSION_PROFILES,
  PrincipalSecurityContext,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import {
  actingAs,
  ADMIN,
  assetCustomFields,
  expect,
  recordHistory,
  recordProcessActions,
  seedAsset,
  signedIn,
  SYSTEM,
  test,
  testTransactor,
} from "#test/support";
import { assetRepository } from "../db";

test("stores a person's value on the asset, caused by the process step", async ({ orm }) => {
  const { action, as } = await warrantyAction(orm);
  const asset = await seedAsset(orm, { name: "Asset 1" });

  await save(orm, action, as("acme.example.ASSET_MANAGER"), asset, {
    "custom.warrantyEnd": "2027-03-01",
  });

  expect(await fieldsOf(orm, asset)).toEqual({ "custom.warrantyEnd": "2027-03-01" });
  expect(await historyOf(orm, asset)).toMatchObject([
    {
      operation: "UPDATED",
      author: { kind: "SIGNED_IN_USER" },
      cause: { kind: "PROCESS_RUN_STEP", ref: `${RUN_ID}/2` },
      changes: [{ field: "fields.custom.warrantyEnd", oldValue: null, newValue: "2027-03-01" }],
    },
  ]);
});

test("writes nothing and adds no history line for empty values", async ({ orm }) => {
  const { action, as } = await warrantyAction(orm);
  const asset = await seedAsset(orm, { name: "Asset 1" });
  await save(orm, action, as("acme.example.ASSET_MANAGER"), asset, {
    "custom.warrantyEnd": "2027-03-01",
  });
  const history = await historyOf(orm, asset);

  await save(orm, action, as("acme.example.ASSET_MANAGER"), asset, {});

  expect(await fieldsOf(orm, asset)).toEqual({ "custom.warrantyEnd": "2027-03-01" });
  expect(await historyOf(orm, asset)).toEqual(history);
});

test("refuses a coordinator who reads assets but cannot update them", async ({ orm }) => {
  const { action, as } = await warrantyAction(orm);
  const asset = await seedAsset(orm, { name: "Asset 1" });

  await expect(
    save(orm, action, as("acme.example.COORDINATOR"), asset, {
      "custom.warrantyEnd": "2027-03-01",
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });

  expect(await fieldsOf(orm, asset)).toEqual({});
  expect(await historyOf(orm, asset)).toEqual([]);
});

test("refuses an owner acting as a coordinator", async ({ orm, seed }) => {
  const { action, grantsOf } = await warrantyAction(orm);
  const asset = await seedAsset(orm, { name: "Asset 1" });
  const ben = actingAs(orm, {
    actor: await seed.owner(),
    employeeId: (await seed.employee()).id,
    definitions: {
      ...PERMISSION_PROFILES,
      EMPLOYEE: { ...PERMISSION_PROFILES.EMPLOYEE, grants: grantsOf("acme.example.COORDINATOR") },
    },
  });

  await expect(
    save(orm, action, ben, asset, { "custom.warrantyEnd": "2027-03-01" }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });

  expect(await fieldsOf(orm, asset)).toEqual({});
  expect(await historyOf(orm, asset)).toEqual([]);
});

test.for([
  ["Broccoli itself", SYSTEM],
  [
    "a public visitor",
    PrincipalSecurityContext.publicVisitor({
      visitorId: "visitor-1",
      processId: "acme.example/warranty",
    }),
  ],
] as const)("refuses %s as the author", async ([, author], { orm }) => {
  const { action } = await warrantyAction(orm);
  const asset = await seedAsset(orm, { name: "Asset 1" });

  await expect(
    save(orm, action, author, asset, { "custom.warrantyEnd": "2027-03-01" }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "records.setFields runs only for a person",
  });

  expect(await fieldsOf(orm, asset)).toEqual({});
  expect(await historyOf(orm, asset)).toEqual([]);
});

test.for(["custom.retired", "custom.nothing", "acme.example.purchasePrice"])(
  "refuses %s as a field assets lack and stores nothing",
  async (id, { orm }) => {
    const { action, as, settings } = await warrantyAction(orm);
    await settings.createCustomField(ADMIN, {
      recordType: ASSET_TYPE,
      type: "text",
      label: "Retired",
    });
    await settings.updateCustomField(ADMIN, { id: "custom.retired", active: false });
    const asset = await seedAsset(orm, { name: "Asset 1" });

    await expect(
      save(orm, action, as("acme.example.ASSET_MANAGER"), asset, { [id]: "1" }),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: `fields.${id}`, code: "unknown" }],
    });

    expect(await fieldsOf(orm, asset)).toEqual({});
    expect(await historyOf(orm, asset)).toEqual([]);
  },
);

test("refuses a date the calendar lacks and stores nothing", async ({ orm }) => {
  const { action, as } = await warrantyAction(orm);
  const asset = await seedAsset(orm, { name: "Asset 1" });

  await expect(
    save(orm, action, as("acme.example.ASSET_MANAGER"), asset, {
      "custom.warrantyEnd": "2027-02-30",
    }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });

  expect(await fieldsOf(orm, asset)).toEqual({});
  expect(await historyOf(orm, asset)).toEqual([]);
});

test("refuses an inactive option and stores nothing", async ({ orm }) => {
  const { action, as, settings } = await warrantyAction(orm);
  await settings.createCustomField(ADMIN, {
    recordType: ASSET_TYPE,
    type: "choice",
    label: "Condition",
    options: [{ label: "New" }, { label: "Used" }],
  });
  await settings.updateCustomField(ADMIN, {
    id: "custom.condition",
    options: [
      { id: "new", label: "New" },
      { id: "used", label: "Used", active: false },
    ],
  });
  const asset = await seedAsset(orm, { name: "Asset 1" });

  await expect(
    save(orm, action, as("acme.example.ASSET_MANAGER"), asset, {
      "custom.warrantyEnd": "2027-03-01",
      "custom.condition": "used",
    }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });

  expect(await fieldsOf(orm, asset)).toEqual({});
  expect(await historyOf(orm, asset)).toEqual([]);
});

test("refuses params naming a record type that takes no custom fields", async ({ orm }) => {
  const { action } = await warrantyAction(orm);
  const params = {
    recordType: "acme.example.Item",
    recordId: "01900000-0000-7000-8000-000000000000",
    values: { "custom.warrantyEnd": "2027-03-01" },
  };

  expect(action.params.safeParse(params).success).toBe(false);
});

const ASSET_TYPE = "acme.example.Asset";
const RUN_ID = "00000000-0000-4000-8000-000000000001";

type SetFieldsAction = Awaited<ReturnType<typeof warrantyAction>>["action"];

/** The action over assets with a Settings field "Warranty end" and a sensitive module field "Purchase price". */
async function warrantyAction(orm: Orm) {
  const assets = await assetCustomFields(orm, [
    {
      id: "acme.example.purchasePrice",
      on: ASSET_TYPE,
      type: "number",
      label: "Purchase price",
      position: 10,
      sensitive: true,
    },
  ]);
  await assets.settings.createCustomField(ADMIN, {
    recordType: ASSET_TYPE,
    type: "date",
    label: "Warranty end",
  });
  const action = recordProcessActions({
    setFields: assets.customFields.setFields,
    recordTypes: assets.recordTypes,
  })["records.setFields"];
  const as = (profile: string) =>
    signedIn(orm, { employeeId: null, grants: assets.grantsOf(profile) });
  return { ...assets, action, as };
}

/** Runs the action as the warranty process's second step would, with `author` saving the page. */
function save(
  orm: Orm,
  action: SetFieldsAction,
  author: SecurityContext,
  assetId: string,
  values: Record<string, string>,
) {
  const run = {
    id: RUN_ID,
    recordType: ASSET_TYPE,
    recordId: assetId,
    subjectEmployeeId: null,
    triggerEvent: null,
  };
  const cause = { kind: "PROCESS_RUN_STEP", ref: `${RUN_ID}/2` } as const;
  const params = action.params.parse({ recordType: ASSET_TYPE, recordId: assetId, values });
  return testTransactor(orm)((tx) =>
    action.run(SYSTEM, tx, { author, run, cause, step: { key: "save" }, params }),
  );
}

async function fieldsOf(orm: Orm, id: string) {
  const [asset] = await assetRepository(orm).findByIds([id]);
  return asset!.fields;
}

async function historyOf(orm: Orm, id: string) {
  return (await recordHistory.read(orm, ASSET_TYPE, id, {})).edges.map(({ node }) => node);
}
