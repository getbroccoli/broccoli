import {
  type Browser,
  expect,
  signInEmployee,
  test,
  TEST_OWNER,
  type TestEnv,
} from "#test/support";

const pdf = Buffer.from("%PDF-1.7\n");

const COMPANY_DOCUMENTS = `{
  companyDocuments {
    canAdd
    categories {
      category { key name }
      documents { id name employee { id } access { canUpdate canDelete } }
    }
  }
}`;
const RENAME = `mutation($input: RenameDocumentInput!) {
  documents { renameDocument(input: $input) { document { id } error { __typename } } }
}`;
const DELETE = `mutation($input: DeleteDocumentInput!) {
  documents { deleteDocument(input: $input) { deletedDocumentId error { __typename } } }
}`;
const EMPLOYEE_DOCUMENTS = `query($id: ID!) {
  employee(id: $id) { documents { categories { documents { name } } } }
}`;
const DOCUMENT_LIST = `{
  documentList { documents { edges { node { name } } } }
}`;
const HISTORY = `query($id: ID!) {
  recordHistory(recordType: "EMPLOYEE", recordId: $id, changingAnyOf: ["document*"]) {
    edges { node { changes { field newLabel } } }
  }
}`;
const CREATE_AGENT_TOKEN = `mutation($input: CreateAgentTokenInput!) {
  mcpAgents { createAgentToken(input: $input) { secret } }
}`;

test("the owner adds the handbook; Ana sees it under Company and downloads it inline; her upload, rename and delete are refused", async ({
  env,
}) => {
  const { owner, ana } = await ownerAndAna(env);

  const created = await owner.post(companyUploadPath("Employee handbook.pdf"), pdf);
  expect(created.status).toBe(201);
  const { document } = (await created.json()) as { document: { id: string } };
  expect(document).toEqual({
    id: document.id,
    employeeId: null,
    category: "handbook",
    folderId: null,
    name: "Employee handbook.pdf",
    sizeBytes: pdf.length,
    mimeType: "application/pdf",
    addedAt: expect.any(String) as unknown,
  });

  const listed = await ana.browser.graphql(COMPANY_DOCUMENTS);
  expect(await listed.json()).toEqual({
    data: {
      companyDocuments: {
        canAdd: false,
        categories: [
          { category: { key: "policies", name: "Policies" }, documents: [] },
          {
            category: { key: "handbook", name: "Handbook" },
            documents: [
              {
                id: document.id,
                name: "Employee handbook.pdf",
                employee: null,
                access: { canUpdate: false, canDelete: false },
              },
            ],
          },
        ],
      },
    },
  });

  const download = await ana.browser.get(`/api/documents/${document.id}`);
  expect(download.status).toBe(200);
  expect(download.headers.get("content-disposition")).toBe(
    'inline; filename="Employee handbook.pdf"',
  );
  expect(Buffer.from(await download.arrayBuffer())).toEqual(pdf);

  const upload = await ana.browser.post(companyUploadPath("Mine.pdf"), pdf);
  const renamed = await ana.browser.graphql(RENAME, { input: { id: document.id, name: "Mine" } });
  const deleted = await ana.browser.graphql(DELETE, { input: { id: document.id } });
  expect(upload.status).toBe(403);
  expect(await renamed.json()).toMatchObject({ errors: [{ extensions: { code: "FORBIDDEN" } }] });
  expect(await deleted.json()).toMatchObject({ errors: [{ extensions: { code: "FORBIDDEN" } }] });
});

test("the handbook download fails with no session, for Ben acting as Ana, and for an agent token", async ({
  env,
}) => {
  const { ben, ana } = await staff(env);
  const id = await upload(ben.browser, companyUploadPath("Employee handbook.pdf"));
  const url = `${env.url}/api/documents/${id}`;
  const { secret } = await agentToken(ben.browser);

  const anonymous = await fetch(url);
  const withToken = await fetch(url, { headers: { authorization: `Bearer ${secret}` } });
  const acting = await ben.browser.post("/api/auth/act-as", { employeeId: ana.id });
  expect(acting.status).toBe(200);
  const actingAsAna = await ben.browser.get(`/api/documents/${id}`);

  expect([anonymous, actingAsAna, withToken].map(({ status }) => status)).toEqual([401, 404, 401]);
});

test("the handbook is on no employee's Documents section, history or People tab", async ({
  env,
}) => {
  const { owner, ana } = await ownerAndAna(env);
  await upload(owner, companyUploadPath("Employee handbook.pdf"));
  await upload(
    owner,
    `/api/documents?${new URLSearchParams({ employeeId: ana.id, category: "contract", fileName: "contract.pdf" }).toString()}`,
  );

  const section = await owner.graphql(EMPLOYEE_DOCUMENTS, { id: ana.id });
  const people = await owner.graphql(DOCUMENT_LIST);
  const history = await owner.graphql(HISTORY, { id: ana.id });

  const { data } = (await section.json()) as {
    data: { employee: { documents: { categories: { documents: { name: string }[] }[] } } };
  };
  expect(data.employee.documents.categories.flatMap(({ documents }) => documents)).toEqual([
    { name: "contract.pdf" },
  ]);
  expect(await people.json()).toEqual({
    data: { documentList: { documents: { edges: [{ node: { name: "contract.pdf" } }] } } },
  });
  expect(await history.json()).toEqual({
    data: {
      recordHistory: {
        edges: [
          {
            node: {
              changes: [
                { field: "document", newLabel: "contract.pdf" },
                { field: "documentCategory", newLabel: "Contract" },
              ],
            },
          },
        ],
      },
    },
  });
});

function companyUploadPath(fileName: string): string {
  return `/api/documents?${new URLSearchParams({ category: "handbook", fileName }).toString()}`;
}

async function upload(browser: Browser, path: string): Promise<string> {
  const response = await browser.post(path, pdf);
  expect(response.status).toBe(201);
  return ((await response.json()) as { document: { id: string } }).document.id;
}

async function agentToken(browser: Browser): Promise<{ secret: string }> {
  const response = await browser.graphql(CREATE_AGENT_TOKEN, {
    input: { name: "Factory", areas: [{ id: "timeOff", access: "READ_AND_WRITE" }] },
  });
  const { data } = (await response.json()) as {
    data: { mcpAgents: { createAgentToken: { secret: string } } };
  };
  return data.mcpAgents.createAgentToken;
}

/** The signed-in owner's browser, who has no employee, and Ana Silva, who holds only Employee. */
async function ownerAndAna(env: TestEnv) {
  const { browser: owner } = await env.signInAsOwner();
  const ana = await signInEmployee(env, "Ana");
  return { owner, ana };
}

/** Ben Okafor, an admin, and Ana Silva, who holds only Employee; both signed in. */
async function staff(env: TestEnv) {
  await env.seed.owner();
  const credentials = { email: "ben@example.com", password: TEST_OWNER.password };
  const benUser = await env.seed.user({ ...credentials, permissionProfiles: ["ADMIN"] });
  await env.seed.employee({ firstName: "Ben", lastName: "Okafor", userId: benUser.id });
  const { browser } = await env.signIn(credentials);
  const ana = await signInEmployee(env, "Ana");
  return { ben: { browser }, ana };
}
