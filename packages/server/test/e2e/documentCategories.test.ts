import { type Browser, expect, signInEmployee, test } from "#test/support";

const CREATE_CATEGORY = `mutation($input: CreateDocumentCategoryInput!) {
  documents { createCategory(input: $input) {
    documentCategorySetting {
      key name kind sensitive approval documentCount
      reachedBy { profileKey profileLabel scopes }
      gainsIfOrdinary { profileKey }
    }
    error { __typename ... on InvalidInputError { fields { field code } } }
  } }
}`;
const SETTINGS = `query { documentCategorySettings { key name } }`;
const CREATE_AGENT_TOKEN = `mutation($input: CreateAgentTokenInput!) {
  mcpAgents { createAgentToken(input: $input) { secret } }
}`;

test("lets an HR profile create a category over GraphQL and refuses an employee, no session and an agent token", async ({
  env,
}) => {
  const owner = await env.signInAsOwner();
  const { key: hrKey } = await env.seed.permissionProfile({
    label: "HR",
    operations: ["documents.MANAGE_CATEGORIES"],
  });
  const priya = await signInEmployee(env, "Priya", [hrKey]);
  const ana = await signInEmployee(env, "Ana");
  const { secret } = await agentToken(owner.browser);
  const visaLetters = { input: { name: "Visa letters", kind: "EMPLOYEE_DOCUMENTS" } };

  const created = await priya.browser.graphql(CREATE_CATEGORY, visaLetters);
  const asAna = await ana.browser.graphql(CREATE_CATEGORY, visaLetters);
  const anonymous = await env.browser().graphql(SETTINGS);
  const withToken = await fetch(`${env.url}/api/graphql`, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    body: JSON.stringify({ query: SETTINGS }),
  });

  const body = (await created.json()) as {
    data: { documents: { createCategory: { documentCategorySetting: { key: string } } } };
  };
  expect(body).toMatchObject({
    data: {
      documents: {
        createCategory: {
          documentCategorySetting: {
            name: "Visa letters",
            kind: "EMPLOYEE_DOCUMENTS",
            sensitive: false,
            approval: "NO_APPROVAL",
            documentCount: 0,
            reachedBy: [{ profileKey: "ADMIN", profileLabel: "Admin", scopes: ["all"] }],
            gainsIfOrdinary: [],
          },
          error: null,
        },
      },
    },
  });
  expect(body.data.documents.createCategory.documentCategorySetting.key).toMatch(/^custom\./);
  expect(await asAna.json()).toMatchObject({ errors: [{ extensions: { code: "FORBIDDEN" } }] });
  expect(await anonymous.json()).toMatchObject({
    errors: [{ extensions: { code: "UNAUTHENTICATED" } }],
  });
  expect(await withToken.json()).toMatchObject({
    errors: [{ extensions: { code: "UNAUTHENTICATED" } }],
  });
  const listed = (await (await priya.browser.graphql(SETTINGS)).json()) as {
    data: { documentCategorySettings: { name: string }[] };
  };
  expect(
    listed.data.documentCategorySettings.filter(({ name }) => name === "Visa letters"),
  ).toHaveLength(1);
});

async function agentToken(browser: Browser): Promise<{ secret: string }> {
  const response = await browser.graphql(CREATE_AGENT_TOKEN, {
    input: { name: "Factory", access: "READ_AND_WRITE", modules: ["timeOff"] },
  });
  const { data } = (await response.json()) as {
    data: { mcpAgents: { createAgentToken: { secret: string } } };
  };
  return data.mcpAgents.createAgentToken;
}
