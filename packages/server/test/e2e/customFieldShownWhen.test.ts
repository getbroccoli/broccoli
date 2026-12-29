import { expect, signInEmployee, test } from "#test/support";

test("an admin shows Visa expiry only when Right to work is Visa, then always", async ({ env }) => {
  const { browser: admin } = await signInEmployee(env, "Avery", ["ADMIN"]);
  const rightToWork = [{ label: "British" }, { label: "Visa" }];
  await admin.graphql(create, {
    input: { recordType: "employee", type: "CHOICE", label: "Right to work", options: rightToWork },
  });
  const rule = { field: "custom.rightToWork", values: ["visa"] };

  await admin.graphql(create, {
    input: { recordType: "employee", type: "DATE", label: "Visa expiry", shownWhen: rule },
  });
  const ruled = await admin.graphql(ruleOfVisaExpiry);
  await admin.graphql(update, { input: { id: "custom.visaExpiry", shownWhen: null } });
  const always = await admin.graphql(ruleOfVisaExpiry);

  expect(await ruled.json()).toMatchObject(visaExpiryRule(rule));
  expect(await always.json()).toMatchObject(visaExpiryRule(null));
});

const create = `mutation Create($input: CustomFieldCreateInput!) {
  customFields { create(input: $input) { field { id } error { __typename } } }
}`;

const update = `mutation Update($input: CustomFieldUpdateInput!) {
  customFields { update(input: $input) { field { id } error { __typename } } }
}`;

const ruleOfVisaExpiry = `{ customFields(on: "Employee") { id shownWhen { field values } } }`;

function visaExpiryRule(shownWhen: { field: string; values: string[] } | null) {
  const fields = [
    { id: "custom.rightToWork", shownWhen: null },
    { id: "custom.visaExpiry", shownWhen },
  ];
  return { data: { customFields: expect.arrayContaining(fields) as unknown } };
}
