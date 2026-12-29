import { createRecord, expect, signInEmployee, test, type Browser } from "#test/support";

/** The seeded "Electronic device" category. */
const LAPTOPS = "c644eef3-1679-48eb-83f7-9baf79e9a004";
const PRICE = { minor: "189900", currency: "GBP" };
const NOTES = "Screen was scratched before.";

const CALL = `mutation($input:AppPageCallInput!){
  appPages { call(input:$input) { resultJson error { __typename ...on Error { message } } } }
}`;
const SAVE = `mutation($input:RecordSaveFieldInput!){
  records { saveField(input:$input) { error { __typename } } }
}`;
const READ = `query($ids:[ID!]!){
  recordsByIds(recordType:"inventory.Asset",ids:$ids,fields:["serialNumber","holder","purchasePrice","notes"]){
    valuesJson hiddenFields
  }
}`;

test("the price and notes hidden from a team's asset keeper survive what they save", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();
  const lead = await signInEmployee(env, "Leo");
  const report = await signInEmployee(env, "Nora");
  await env.seed.manager(report.id, lead.id);
  await giveTeamKeeper(owner, lead.id);
  const assetId = await assetHeldBy(owner, report.id);

  const [shown] = await read(lead.browser, assetId);
  expect(shown).toEqual({
    valuesJson: { serialNumber: null, holder: report.id, purchasePrice: null, notes: null },
    hiddenFields: ["purchasePrice", "notes"],
  });
  // A form saves the fields it shows: every one the record does not hide.
  await save(lead.browser, assetId, "serialNumber", "C02XK");
  await save(lead.browser, assetId, "notes", "Overwritten unseen.");

  expect(await read(owner, assetId)).toEqual([
    {
      valuesJson: {
        serialNumber: "C02XK",
        holder: report.id,
        purchasePrice: PRICE,
        notes: NOTES,
      },
      hiddenFields: [],
    },
  ]);
});

async function read(browser: Browser, assetId: string) {
  const response = await browser.graphql(READ, { ids: [assetId] });
  return ((await response.json()) as { data: { recordsByIds: object[] } }).data.recordsByIds;
}

async function save(browser: Browser, assetId: string, field: string, value: string) {
  const input = { recordType: "inventory.Asset", recordId: assetId, field, valueJson: value };
  await browser.graphql(SAVE, { input });
}

/** Gives the lead a profile that may change their team's assets, though not everyone's. */
async function giveTeamKeeper(owner: Browser, employeeId: string) {
  const grants = [
    {
      object: "inventory.asset",
      actions: ["read", "update"],
      scope: "all_reports",
      fields: ["*"],
    },
  ];
  const created = await owner.graphql(
    `mutation($input:PermissionProfileCreateInput!){
      permissions { createProfile(input:$input) { profile { key } } }
    }`,
    { input: { label: "Team kit keeper", grants } },
  );
  const body = (await created.json()) as {
    data: { permissions: { createProfile: { profile: { key: string } } } };
  };
  await owner.graphql(
    `mutation($input:EmployeeSetPermissionProfilesInput!){
      employees { setPermissionProfiles(input:$input) { error { __typename } } }
    }`,
    { input: { id: employeeId, profiles: [body.data.permissions.createProfile.profile.key] } },
  );
}

/** An asset with a price and notes, handed out to the employee. */
async function assetHeldBy(owner: Browser, employeeId: string): Promise<string> {
  const model = await createRecord(owner, "inventory.Model", {
    name: "MacBook Pro",
    category: LAPTOPS,
  });
  const assetId = await createRecord(owner, "inventory.Asset", { model, purchasePrice: PRICE });
  await save(owner, assetId, "notes", NOTES);
  await call(owner, "inventory.handOut", {
    assetId,
    holder: employeeId,
    conditionOut: "GOOD",
  });
  return assetId;
}

async function call(browser: Browser, action: string, valuesJson: object): Promise<{ id: string }> {
  const response = await browser.graphql(CALL, { input: { action, valuesJson } });
  const body = (await response.json()) as {
    data: { appPages: { call: { resultJson: { id: string } } } };
  };
  return body.data.appPages.call.resultJson;
}
