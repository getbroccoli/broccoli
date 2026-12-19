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

  expect(await ruled.json()).toEqual(employeeFieldRules([null, rule]));
  expect(await always.json()).toEqual(employeeFieldRules([null, null]));
});

const create = `mutation Create($input: CustomFieldCreateInput!) {
  customFields { create(input: $input) { field { id } error { __typename } } }
}`;

const update = `mutation Update($input: CustomFieldUpdateInput!) {
  customFields { update(input: $input) { field { id } error { __typename } } }
}`;

const ruleOfVisaExpiry = `{ customFields(on: "Employee") { shownWhen { field values } } }`;

function employeeFieldRules(rules: ({ field: string; values: string[] } | null)[]) {
  return { data: { customFields: rules.map((shownWhen) => ({ shownWhen })) } };
}
