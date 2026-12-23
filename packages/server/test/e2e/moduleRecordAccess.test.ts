import { exampleItems, expect, exampleTest as test, signInEmployee } from "#test/support";

test("describes only the record types the caller may read", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");

  const response = await sam.browser.graphql(`{
    recordTypes {
      recordType module label labelPlural titleField
      fields { name label kind options { id label } to filterable sortable }
    }
  }`);

  const { data } = (await response.json()) as { data: { recordTypes: { module: string }[] } };
  const isInventory = ({ module }: { module: string }) => module === "inventory";
  expect(data.recordTypes.filter(isInventory)).toMatchObject([
    { recordType: "inventory.Asset" },
    { recordType: "inventory.Model" },
    { recordType: "inventory.Category" },
    { recordType: "inventory.Holding" },
  ]);
  expect({ data: { recordTypes: data.recordTypes.filter((type) => !isInventory(type)) } }).toEqual({
    data: {
      recordTypes: [
        {
          recordType: "LOCATION",
          module: "broccoli",
          label: "Location",
          labelPlural: "Locations",
          titleField: "name",
          fields: [{ ...fieldDefaults, name: "name", label: "Name", kind: "TEXT" }],
        },
        {
          recordType: "expenses.Claim",
          module: "expenses",
          label: "Claim",
          labelPlural: "Claims",
          titleField: "title",
          fields: [
            { ...fieldDefaults, name: "title", label: "Claim", kind: "TEXT" },
            { ...fieldDefaults, name: "employee", label: "Employee", kind: "PERSON" },
            {
              ...fieldDefaults,
              name: "submitted",
              label: "Submitted",
              kind: "DATE",
              sortable: true,
            },
            {
              ...fieldDefaults,
              name: "status",
              label: "Status",
              kind: "CHOICE",
              options: [
                { id: "submitted", label: "Submitted" },
                { id: "withdrawn", label: "Withdrawn" },
                { id: "to_pay", label: "To pay" },
                { id: "closed", label: "Closed" },
                { id: "paid", label: "Paid" },
              ],
            },
            { ...fieldDefaults, name: "paidOn", label: "Paid date", kind: "DATE", sortable: true },
            {
              ...fieldDefaults,
              name: "paymentMethod",
              label: "Payment method",
              kind: "CHOICE",
              options: [
                { id: "bank_transfer", label: "Bank transfer" },
                { id: "payroll", label: "Payroll" },
                { id: "other", label: "Other" },
              ],
            },
            {
              ...fieldDefaults,
              name: "paymentReference",
              label: "Payment reference",
              kind: "TEXT",
              filterable: false,
            },
            { ...fieldDefaults, name: "total", label: "Total", kind: "MONEY", filterable: false },
            { ...fieldDefaults, name: "labels", label: "Labels", kind: "LABELS" },
          ],
        },
        {
          recordType: "acme.example.Item",
          module: "acme.example",
          label: "Item",
          labelPlural: "Items",
          titleField: "reference",
          fields: [
            { ...fieldDefaults, name: "reference", label: "Reference", kind: "TEXT" },
            {
              ...fieldDefaults,
              name: "asset",
              label: "Asset",
              kind: "LINK",
              to: "acme.example.Asset",
            },
            { ...fieldDefaults, name: "assetName", label: "Asset name", kind: "TEXT" },
            {
              ...fieldDefaults,
              name: "location",
              label: "Location",
              kind: "LINK",
              to: "LOCATION",
            },
            { ...fieldDefaults, name: "assignee", label: "Assignee", kind: "PERSON" },
            { ...fieldDefaults, name: "coordinator", label: "Coordinator", kind: "PERSON" },
            { ...fieldDefaults, name: "date", label: "Date", kind: "DATE", sortable: true },
            {
              ...fieldDefaults,
              name: "status",
              label: "Status",
              kind: "CHOICE",
              options: [
                { id: "planned", label: "Planned" },
                { id: "active", label: "Active" },
                { id: "done", label: "Done" },
              ],
            },
            {
              ...fieldDefaults,
              name: "notes",
              label: "Notes",
              kind: "MARKDOWN",
              filterable: false,
            },
            { ...fieldDefaults, name: "points", label: "Points", kind: "NUMBER" },
            { ...fieldDefaults, name: "cost", label: "Cost", kind: "MONEY", sortable: true },
            { ...fieldDefaults, name: "done", label: "Done", kind: "BOOLEAN", filterable: false },
            {
              ...fieldDefaults,
              name: "members",
              label: "Members",
              kind: "PEOPLE",
              filterable: false,
            },
            { ...fieldDefaults, name: "labels", label: "Labels", kind: "LABELS" },
          ],
        },
      ],
    },
  });
});

test("refuses an assignee who asks to list assets", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");

  const response = await sam.browser.graphql(
    '{ records(recordType: "acme.example.Asset") { edges { node { id } } } }',
  );

  expect(await response.json()).toMatchObject({
    data: null,
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });
});

test("reports that an admin may delete both records and edit the item's assignee, notes and asset and the asset's name", async ({
  env,
}) => {
  const { admin, own, asset } = await exampleItems(env);

  const response = await admin.browser.graphql(
    `query Access($item: ID!, $asset: ID!) {
    items: recordsByIds(recordType: "acme.example.Item", ids: [$item]) { ...Access }
    assets: recordsByIds(recordType: "acme.example.Asset", ids: [$asset]) { ...Access }
  }
  fragment Access on RecordRow { id recordType access { canUpdate canDelete editableFields } }`,
    { item: own, asset },
  );

  const itemAccess = {
    canUpdate: true,
    canDelete: true,
    editableFields: ["assignee", "notes", "asset", "location", "cost"],
  };
  const assetAccess = { canUpdate: true, canDelete: true, editableFields: ["name"] };
  expect(await response.json()).toEqual({
    data: {
      items: [{ id: own, recordType: "acme.example.Item", access: itemAccess }],
      assets: [{ id: asset, recordType: "acme.example.Asset", access: assetAccess }],
    },
  });
});

test.for(["CONSTRUCTOR", "__PROTO__", "HAS_OWN_PROPERTY"])(
  "refuses to list, read history for, or clone the unknown record type %s",
  async (recordType, { env }) => {
    await env.seed.owner();
    const { browser } = await signInEmployee(env, "Ben", ["ADMIN"]);
    const forbidden = { data: null, errors: [{ extensions: { code: "FORBIDDEN" } }] };

    const list = await browser.graphql(
      "query($type: ID!) { records(recordType: $type) { edges { cursor } } }",
      { type: recordType },
    );
    expect(await list.json()).toMatchObject(forbidden);

    const history = await browser.graphql(
      "query($type: String!, $id: ID!) { recordHistory(recordType: $type, recordId: $id) { edges { cursor } } }",
      { type: recordType, id: missingId },
    );
    expect(await history.json()).toMatchObject(forbidden);

    const clone = await browser.graphql(
      `mutation($input: RecordCloneInput!) {
        records { clone(input: $input) { clone { id } error { __typename } } }
      }`,
      { input: { recordType, id: missingId, name: "Copy" } },
    );
    expect(await clone.json()).toEqual({
      data: { records: { clone: { clone: null, error: { __typename: "InvalidInputError" } } } },
    });
  },
);

const missingId = "00000000-0000-4000-8000-000000000001";
const fieldDefaults = { options: [], to: null, filterable: true, sortable: false };
