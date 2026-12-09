import { ADMIN, assetCustomFields, customFieldsService, expect, test } from "#test/support";

test("lists assets among the records that take custom fields", async ({ orm }) => {
  const { settings } = await assetCustomFields(orm);

  const records = await settings.listCustomFieldRecords(ADMIN);

  const assets = records.find(({ recordType }) => recordType === ASSET_TYPE)!;
  expect(assets).toMatchObject({ module: "acme.example", label: "Assets", hasList: false });
  expect(assets.builtInFields.map(({ name }) => name)).toEqual([
    "name",
    "pointsDone",
    "pointsTotal",
  ]);
});

test("refuses a Settings field on assets labelled as a built-in field", async ({ orm }) => {
  const { settings } = await assetCustomFields(orm);

  await expect(
    settings.createCustomField(ADMIN, { recordType: ASSET_TYPE, type: "text", label: "Name" }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "label", code: "taken" }],
  });
});

test("refuses at the start a module field on RecordRow", async ({ orm }) => {
  await expect(
    assetCustomFields(orm, [
      { id: "acme.example.serial", on: "RecordRow", type: "text", label: "Serial", position: 10 },
    ]),
  ).rejects.toThrow(
    "Module acme.example: custom field acme.example.serial is on RecordRow, which takes no custom fields.",
  );
});

test("starts with the Example module off and a Settings field on assets stored", async ({
  orm,
}) => {
  const { settings } = await assetCustomFields(orm);
  await settings.createCustomField(ADMIN, { recordType: ASSET_TYPE, type: "date", label: "Due" });
  const exampleOff = customFieldsService(orm, []);

  await exampleOff.load();

  const records = await exampleOff.settings.listCustomFieldRecords(ADMIN);
  expect(records.map(({ recordType }) => recordType)).not.toContain(ASSET_TYPE);
});

const ASSET_TYPE = "acme.example.Asset";
