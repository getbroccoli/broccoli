import { type Browser, expect, signInEmployee, test, type TestEnv } from "#test/support";

test("an option update without active keeps inactive options inactive and adds new ones active", async ({
  env,
}) => {
  const admin = await signInAdmin(env);
  await admin.graphql(create, { input: tShirtSize });
  await admin.graphql(update, {
    input: {
      id: "custom.tShirtSize",
      options: [
        { id: "s", label: "S", active: true },
        { id: "m", label: "M", active: false },
        { id: "l", label: "L", active: true },
      ],
    },
  });

  const updated = await admin.graphql(update, {
    input: {
      id: "custom.tShirtSize",
      options: [
        { id: "s", label: "S" },
        { id: "m", label: "M" },
        { id: "l", label: "L" },
        { label: "XL" },
      ],
    },
  });

  expect(await updated.json()).toMatchObject({
    data: {
      customFields: {
        update: {
          field: {
            options: [
              { id: "s", label: "S", active: true },
              { id: "m", label: "M", active: false },
              { id: "l", label: "L", active: true },
              { id: "xl", label: "XL", active: true },
            ],
          },
          error: null,
        },
      },
    },
  });
});

const fieldSelection = `field { id options { id label active } }
    error { __typename ... on Error { message } }`;

const create = `mutation Create($input: CustomFieldCreateInput!) {
  customFields { create(input: $input) { ${fieldSelection} } }
}`;

const update = `mutation Update($input: CustomFieldUpdateInput!) {
  customFields { update(input: $input) { ${fieldSelection} } }
}`;

const tShirtSize = {
  recordType: "employee",
  type: "CHOICE",
  label: "T-shirt size",
  options: [{ label: "S" }, { label: "M" }, { label: "L" }],
};

async function signInAdmin(env: TestEnv): Promise<Browser> {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Avery", ["ADMIN"]);
  return browser;
}
