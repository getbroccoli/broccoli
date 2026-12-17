import { seedItem } from "@getbroccoli/module-example/testing";

import { type Browser, exampleItems, exampleTest as test, expect, ITEM_TYPE } from "#test/support";

test("describes an item's cost as money in the company currency", async ({ env }) => {
  const { admin } = await exampleItems(env);

  expect(await costDescription(admin.browser)).toEqual({
    name: "cost",
    kind: "MONEY",
    currency: "GBP",
    anyCurrency: true,
  });
});

test("a new company currency changes new costs but keeps saved ones", async ({ env }) => {
  const { orm, admin } = await exampleItems(env);
  const itemId = await seedItem(orm, { reference: "I-9", costMinor: 18640n, costCurrency: "GBP" });

  const response = await setCurrency(admin.browser, "EUR");

  expect(await response.json()).toEqual({
    data: {
      company: { setCurrency: { company: { id: "company", currency: "EUR" }, error: null } },
    },
  });
  expect(await costDescription(admin.browser)).toMatchObject({ currency: "EUR" });
  expect(await costOf(admin.browser, itemId)).toEqual({ minor: "18640", currency: "GBP" });
});

test("saves an item's cost and returns it as JSON money", async ({ env }) => {
  const { admin, unassigned } = await exampleItems(env);

  const response = await admin.browser.graphql(
    `mutation($input: RecordSaveFieldInput!) {
      records { saveField(input: $input) { record { id valuesJson } error { __typename } } }
    }`,
    {
      input: {
        recordType: ITEM_TYPE,
        recordId: unassigned,
        field: "cost",
        valueJson: { minor: "18640", currency: "GBP" },
      },
    },
  );

  expect(await response.json()).toMatchObject({
    data: {
      records: {
        saveField: {
          record: { id: unassigned, valuesJson: { cost: { minor: "18640", currency: "GBP" } } },
          error: null,
        },
      },
    },
  });
});

test("refuses an admin resetting setup", async ({ env }) => {
  const { admin } = await exampleItems(env);

  const response = await admin.browser.graphql(
    "mutation { system { resetSetup { setup { step } error { __typename } } } }",
  );

  expect(await response.json()).toMatchObject({
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });
});

test("refuses an employee setting the company currency", async ({ env }) => {
  const { sam } = await exampleItems(env);

  const response = await setCurrency(sam.browser, "EUR");

  expect(await response.json()).toMatchObject({
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });
});

test("refuses an employee reading the company currency", async ({ env }) => {
  const { sam } = await exampleItems(env);

  const response = await sam.browser.graphql("{ company { currency } }");

  expect(await response.json()).toMatchObject({
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });
});

function setCurrency(browser: Browser, currency: string) {
  return browser.graphql(
    `mutation($currency: String!) {
      company {
        setCurrency(currency: $currency) {
          company { id currency }
          error { __typename ... on Error { message } }
        }
      }
    }`,
    { currency },
  );
}

async function costDescription(browser: Browser) {
  const response = await browser.graphql(
    "{ recordTypes { recordType fields { name kind currency anyCurrency } } }",
  );
  const body = (await response.json()) as {
    data: { recordTypes: { recordType: string; fields: { name: string }[] }[] };
  };
  const item = body.data.recordTypes.find(({ recordType }) => recordType === ITEM_TYPE);
  return item?.fields.find(({ name }) => name === "cost");
}

async function costOf(browser: Browser, itemId: string) {
  const response = await browser.graphql(
    `query($id: ID!) {
      recordsByIds(recordType: "acme.example.Item", ids: [$id], fields: ["cost"]) { valuesJson }
    }`,
    { id: itemId },
  );
  const body = (await response.json()) as {
    data: { recordsByIds: { valuesJson: { cost: unknown } }[] };
  };
  return body.data.recordsByIds[0]?.valuesJson.cost;
}
