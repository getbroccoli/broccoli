import type { Browser } from "@broccoli/api/testing";
import { seedAsset } from "@broccoli/module-example/testing";

import { databaseFor, expect, exampleTest as test, signInEmployee } from "#test/support";

test("the owner adds Warranty end to assets, sets it, sorts by it and makes it inactive", async ({
  env,
}) => {
  const { browser } = await env.signInAsOwner();
  const orm = databaseFor(env);
  const van1 = await seedAsset(orm, { name: "Van-1" });
  const van2 = await seedAsset(orm, { name: "Van-2" });
  const van3 = await seedAsset(orm, { name: "Van-3" });

  const created = await browser.graphql(createField, { input: warrantyEnd });
  expect(await created.json()).toMatchObject({
    data: { customFields: { create: { field: { id: "custom.warrantyEnd" }, error: null } } },
  });
  for (const [assetId, date] of [
    [van1, "2027-03-01"],
    [van2, "2026-06-30"],
  ]) {
    expect(await setWarrantyEnd(browser, assetId!, date!)).toEqual({
      data: { appPages: { call: { resultJson: null, error: null } } },
    });
  }

  const byIds = await browser.graphql(
    `query($ids:[ID!]!){recordsByIds(recordType:"acme.example.Asset",ids:$ids,fields:["custom.warrantyEnd"]){valuesJson}}`,
    { ids: [van1, van3] },
  );
  expect(await byIds.json()).toEqual({
    data: {
      recordsByIds: [
        { valuesJson: { "custom.warrantyEnd": "2027-03-01" } },
        { valuesJson: { "custom.warrantyEnd": null } },
      ],
    },
  });
  const sorted = await browser.graphql(byWarrantyEnd);
  expect(await sorted.json()).toEqual({
    data: { records: { edges: [van2, van1, van3].map((id) => ({ node: { id } })) } },
  });
  const page = await browser.graphql(`{ appPage(path: "/assets/Van-1") { specJson } }`);
  expect(await page.json()).toMatchObject({
    data: {
      appPage: {
        specJson: {
          elements: {
            facts: {
              type: "RecordDetail",
              props: { fields: ["pointsDone", "pointsTotal", "custom.warrantyEnd"] },
            },
          },
        },
      },
    },
  });

  await browser.graphql(updateField, { input: { id: "custom.warrantyEnd", active: false } });

  expect(await assetFieldNames(browser)).not.toContain("custom.warrantyEnd");
  const refused = await browser.graphql(byWarrantyEnd);
  expect(await refused.json()).toMatchObject({
    data: null,
    errors: [
      {
        extensions: {
          code: "INVALID_INPUT",
          fieldErrors: [{ field: "order.custom.warrantyEnd", code: "not_sortable" }],
        },
      },
    ],
  });
});

test("an employee without an asset read grant neither reads nor sees assets", async ({ env }) => {
  await env.seed.owner();
  const samuel = await signInEmployee(env, "Samuel");
  const van = await seedAsset(databaseFor(env), { name: "Van-1" });

  const list = await samuel.browser.graphql(
    '{ records(recordType: "acme.example.Asset") { edges { node { id } } } }',
  );
  const byIds = await samuel.browser.graphql(
    `query($ids:[ID!]!){recordsByIds(recordType:"acme.example.Asset",ids:$ids){id}}`,
    { ids: [van] },
  );
  const types = await samuel.browser.graphql("{ recordTypes { recordType } }");

  for (const refused of [await list.json(), await byIds.json()]) {
    expect(refused).toMatchObject({ data: null, errors: [{ extensions: { code: "FORBIDDEN" } }] });
  }
  const { data } = (await types.json()) as { data: { recordTypes: { recordType: string }[] } };
  expect(data.recordTypes.map(({ recordType }) => recordType)).not.toContain("acme.example.Asset");
});

const warrantyEnd = { recordType: "acme.example.Asset", type: "DATE", label: "Warranty end" };

const createField = `mutation Create($input: CustomFieldCreateInput!) {
  customFields { create(input: $input) { field { id } error { __typename } } }
}`;

const updateField = `mutation Update($input: CustomFieldUpdateInput!) {
  customFields { update(input: $input) { field { id } error { __typename } } }
}`;

const byWarrantyEnd = `{
  records(recordType: "acme.example.Asset", order: {field: "custom.warrantyEnd", direction: ASC}) {
    edges { node { id } }
  }
}`;

async function setWarrantyEnd(browser: Browser, assetId: string, date: string) {
  const response = await browser.graphql(
    `mutation($input:AppPageCallInput!){
 appPages{call(input:$input){resultJson error{__typename}}}
 }`,
    {
      input: {
        action: "acme.example.setAssetFields",
        valuesJson: { assetId, values: { "custom.warrantyEnd": date } },
      },
    },
  );
  return response.json();
}

async function assetFieldNames(browser: Browser) {
  const response = await browser.graphql("{ recordTypes { recordType fields { name } } }");
  const body = (await response.json()) as {
    data: { recordTypes: { recordType: string; fields: { name: string }[] }[] };
  };
  const assets = body.data.recordTypes.find(
    ({ recordType }) => recordType === "acme.example.Asset",
  );
  return assets!.fields.map(({ name }) => name);
}
