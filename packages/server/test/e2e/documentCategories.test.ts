import { sql } from "@getbroccoli/sdk/db";

import { type Browser, databaseFor, expect, signInEmployee, test } from "#test/support";

const CREATE_CATEGORY = `mutation($input: CreateDocumentCategoryInput!) {
  documents { createCategory(input: $input) {
    documentCategorySetting {
      key name kind sensitive approval documentCount
      reachedBy { profileKey profileLabel scopes }
      gainsIfOrdinary { profileKey }
      losesIfSensitive { profileKey }
    }
    error { __typename ... on InvalidInputError { fields { field code } } }
  } }
}`;
const SETTINGS = `query { documentCategorySettings { key name } }`;
const CREATE_AGENT_TOKEN = `mutation($input: CreateAgentTokenInput!) {
  mcpAgents { createAgentToken(input: $input) { secret } }
}`;
const SETUP = `query { documentSetup { isSetUp canSetUp suggestions { key } } }`;
const SET_UP = `mutation($input: SetUpDocumentCategoriesInput!) {
  documents { setUpWithCategories(input: $input) {
    documentSetup { isSetUp } error { __typename }
  } }
}`;
const SET_UP_SIMPLE = `mutation {
  documents { setUpWithoutCategories { documentSetup { isSetUp } error { __typename } } }
}`;
const SET_LABELS = `mutation($input: SetRecordLabelsInput!) {
  setRecordLabels(input: $input) { recordLabels { labels { name } } error { __typename } }
}`;
const CREATE_LABEL = `mutation($input: CreateLabelInput!) {
  createLabel(input: $input) { label { id } }
}`;
const SET_VISIBILITY = `mutation($input: SetDocumentVisibilityInput!) {
  documents { setDocumentVisibility(input: $input) {
    document { visibility canChangeVisibility labels { id } } error { __typename }
  } }
}`;
const SET_CATEGORY_VISIBILITY = `mutation($input: SetDocumentCategoryVisibilityInput!) {
  documents { setCategoryVisibility(input: $input) {
    documentCategorySetting { visibility } error { __typename }
  } }
}`;

test("the owner sets documents up with Contract, then hides one of Ana's contracts from her", async ({
  env,
}) => {
  const owner = await env.signInAsOwner();
  const ana = await signInEmployee(env, "Ana");
  await databaseFor(env).execute(sql`delete from document_categories`);
  const graphql = async (browser: Browser, query: string, variables?: Record<string, unknown>) =>
    (await browser.graphql(query, variables)).json();

  expect(await graphql(ana.browser, SETUP)).toEqual({
    data: { documentSetup: { isSetUp: false, canSetUp: false, suggestions: [] } },
  });
  expect(
    await graphql(owner.browser, SET_UP, {
      input: { suggestionKeys: ["contract"], ownCategories: [] },
    }),
  ).toEqual({
    data: { documents: { setUpWithCategories: { documentSetup: { isSetUp: true }, error: null } } },
  });
  expect(await graphql(owner.browser, SET_UP_SIMPLE)).toMatchObject({
    data: { documents: { setUpWithoutCategories: { error: { __typename: "ConflictError" } } } },
  });

  const file = new URLSearchParams({
    employeeId: ana.id,
    category: "contract",
    fileName: "contract.pdf",
    visibility: "VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER",
  });
  const added = await owner.browser.post(
    `/api/documents?${file.toString()}`,
    Buffer.from("%PDF-1.7\n"),
  );
  const { document } = (await added.json()) as { document: { id: string } };
  expect((await ana.browser.get(`/api/documents/${document.id}`)).status).toBe(200);

  expect(
    await graphql(owner.browser, SET_VISIBILITY, {
      input: { id: document.id, visibility: "VISIBLE_TO_HR_ONLY" },
    }),
  ).toEqual({
    data: {
      documents: {
        setDocumentVisibility: {
          document: { visibility: "VISIBLE_TO_HR_ONLY", canChangeVisibility: true, labels: [] },
          error: null,
        },
      },
    },
  });
  expect((await ana.browser.get(`/api/documents/${document.id}`)).status).toBe(404);
  expect(
    await graphql(owner.browser, SET_CATEGORY_VISIBILITY, {
      input: { key: "contract", visibility: "VISIBLE_TO_HR_ONLY" },
    }),
  ).toMatchObject({
    data: {
      documents: {
        setCategoryVisibility: { documentCategorySetting: { visibility: "VISIBLE_TO_HR_ONLY" } },
      },
    },
  });
});

test("the owner sets documents up without categories, then labels a document only Ana and HR read", async ({
  env,
}) => {
  const owner = await env.signInAsOwner();
  const ana = await signInEmployee(env, "Ana");
  const ben = await signInEmployee(env, "Ben");
  await databaseFor(env).execute(sql`delete from document_categories`);

  const setUp = await owner.browser.graphql(SET_UP_SIMPLE);
  const { data } = (await (await owner.browser.graphql(SETTINGS)).json()) as {
    data: { documentCategorySettings: { key: string }[] };
  };
  const file = new URLSearchParams({
    employeeId: ana.id,
    category: "general_employee",
    fileName: "contract.pdf",
  });
  const added = await owner.browser.post(
    `/api/documents?${file.toString()}`,
    Buffer.from("%PDF-1.7\n"),
  );
  const { document } = (await added.json()) as { document: { id: string } };
  const created = await owner.browser.graphql(CREATE_LABEL, { input: { name: "Probation" } });
  const label = ((await created.json()) as { data: { createLabel: { label: { id: string } } } })
    .data.createLabel.label;
  const labelled = await owner.browser.graphql(SET_LABELS, {
    input: { recordType: "DOCUMENT", recordId: document.id, labelIds: [label.id] },
  });

  expect(await setUp.json()).toMatchObject({
    data: { documents: { setUpWithoutCategories: { documentSetup: { isSetUp: true } } } },
  });
  expect(data.documentCategorySettings.map(({ key }) => key).sort()).toEqual([
    "general_company",
    "general_employee",
  ]);
  expect(await labelled.json()).toEqual({
    data: { setRecordLabels: { recordLabels: { labels: [{ name: "Probation" }] }, error: null } },
  });
  expect((await ana.browser.get(`/api/documents/${document.id}`)).status).toBe(200);
  expect((await ben.browser.get(`/api/documents/${document.id}`)).status).toBe(404);
});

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
            losesIfSensitive: [{ profileKey: "ADMIN" }],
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
    input: { name: "Factory", areas: [{ id: "timeOff", access: "READ_AND_WRITE" }] },
  });
  const { data } = (await response.json()) as {
    data: { mcpAgents: { createAgentToken: { secret: string } } };
  };
  return data.mcpAgents.createAgentToken;
}
