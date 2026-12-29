import { exampleItems, exampleTest, expect, ITEM_TYPE } from "#test/support";

exampleTest("sets and reads an example item's colour over GraphQL", async ({ env }) => {
  const { admin, own } = await exampleItems(env);

  const changed = await admin.browser.graphql(
    `mutation($input: RecordSetColourInput!) {
      records { setColour(input: $input) { record { id colour } error { __typename } } }
    }`,
    { input: { recordType: ITEM_TYPE, recordId: own, colour: "PURPLE" } },
  );
  const read = await admin.browser.graphql(
    `query($recordType: ID!, $ids: [ID!]!) {
      recordsByIds(recordType: $recordType, ids: $ids, fields: []) { id colour canSetColour }
    }`,
    { recordType: ITEM_TYPE, ids: [own] },
  );

  const record = { id: own, colour: "PURPLE" };
  expect(await changed.json()).toEqual({
    data: { records: { setColour: { record, error: null } } },
  });
  expect(await read.json()).toEqual({
    data: { recordsByIds: [{ ...record, canSetColour: true }] },
  });
});
