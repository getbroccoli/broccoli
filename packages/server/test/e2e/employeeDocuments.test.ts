import { sql } from "@getbroccoli/sdk/db";

import {
  type Browser,
  databaseFor,
  expect,
  signInEmployee,
  test,
  TEST_OWNER,
  type TestEnv,
} from "#test/support";

const pdf = Buffer.from("%PDF-1.7\n");

const DOCUMENTS = `query($id: ID!) {
  employee(id: $id) {
    documents {
      canAdd
      categories {
        category { key name }
        documents {
          id name category { key name } sizeBytes mimeType opensInline url
          addedBy { id } access { canUpdate canDelete }
        }
      }
    }
  }
}`;
const RENAME = `mutation($input: RenameDocumentInput!) {
  documents { renameDocument(input: $input) {
    document { id name category { key } }
    error { __typename ... on InvalidInputError { fields { field code } } }
  } }
}`;
const MOVE = `mutation($input: MoveDocumentInput!) {
  documents { moveDocument(input: $input) {
    document { id name category { key name } }
    error { __typename ... on InvalidInputError { fields { field code } } }
  } }
}`;
const DELETE = `mutation($input: DeleteDocumentInput!) {
  documents { deleteDocument(input: $input) { deletedDocumentId error { __typename } } }
}`;
const CREATE_FOLDER = `mutation($employeeId: ID!, $category: ID!, $parentId: ID, $name: String!) {
  documents { createDocumentFolder(input: { employeeId: $employeeId, category: $category, parentId: $parentId, name: $name }) {
    folder { id name parentId }
    error { __typename ... on InvalidInputError { fields { field code } } }
  } }
}`;
const DELETE_FOLDER = `mutation($id: ID!) {
  documents { deleteDocumentFolder(input: { id: $id }) { error { __typename } } }
}`;
const DOCUMENTS_WITH_FOLDERS = `query($id: ID!) {
  employee(id: $id) {
    documents {
      categories {
        category { key }
        folders { id name parentId }
        documents { id folderId }
        canAdd
      }
    }
  }
}`;
const CREATE_AGENT_TOKEN = `mutation($input: CreateAgentTokenInput!) {
  mcpAgents { createAgentToken(input: $input) { secret } }
}`;
const HISTORY = `query($id: ID!) {
  recordHistory(recordType: "EMPLOYEE", recordId: $id, changingAnyOf: ["document*"]) {
    edges { node { operation author { email } changes { field oldLabel newLabel } } }
  }
  employee(id: $id) { history { edges { node { operation changes { field newLabel } } } } }
}`;

test("Ben adds Ana Silva contract.pdf to Ana's Contract, it downloads inline with private, no-store, and deleting it removes the bytes and leaves Ben's page of Ana's history without its lines", async ({
  env,
}) => {
  const { ben, ana } = await staff(env);

  const created = await ben.browser.post(uploadPath(ana.id, "Ana Silva contract.pdf"), pdf);
  expect(created.status).toBe(201);
  const { document } = (await created.json()) as { document: { id: string } };
  expect(document).toEqual({
    id: document.id,
    employeeId: ana.id,
    category: "contract",
    folderId: null,
    name: "Ana Silva contract.pdf",
    sizeBytes: pdf.length,
    mimeType: "application/pdf",
    addedAt: expect.any(String) as unknown,
  });

  const listed = (await (await ben.browser.graphql(DOCUMENTS, { id: ana.id })).json()) as {
    data: { employee: { documents: { canAdd: boolean; categories: unknown[] } } };
  };
  const { documents } = listed.data.employee;
  expect(documents.canAdd).toBe(true);
  expect(documents.categories).toHaveLength(9);
  expect(documents.categories[0]).toEqual({
    category: { key: "contract", name: "Contract" },
    documents: [
      {
        id: document.id,
        name: "Ana Silva contract.pdf",
        category: { key: "contract", name: "Contract" },
        sizeBytes: pdf.length,
        mimeType: "application/pdf",
        opensInline: true,
        url: `/api/documents/${document.id}`,
        addedBy: { id: ben.id },
        access: { canUpdate: true, canDelete: true },
      },
    ],
  });

  const download = await ben.browser.get(`/api/documents/${document.id}`);
  expect(download.status).toBe(200);
  expect(Object.fromEntries(download.headers)).toMatchObject({
    "content-type": "application/pdf",
    "content-disposition": 'inline; filename="Ana Silva contract.pdf"',
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox; frame-ancestors 'self'",
    "cross-origin-resource-policy": "same-origin",
  });
  expect(Buffer.from(await download.arrayBuffer())).toEqual(pdf);

  const orm = databaseFor(env);
  const { rows } = await orm.execute<{ file_id: string }>(
    sql`select file_id from documents where id = ${document.id}`,
  );
  const added = {
    operation: "UPDATED",
    changes: [
      { field: "document", newLabel: "Ana Silva contract.pdf" },
      { field: "documentCategory", newLabel: "Contract" },
    ],
  };
  const beforeDelete = await ben.browser.graphql(HISTORY, { id: ana.id });
  expect(await beforeDelete.json()).toMatchObject({
    data: {
      recordHistory: { edges: [{ node: added }] },
      employee: { history: { edges: [{ node: added }] } },
    },
  });

  const deleted = await ben.browser.graphql(DELETE, { input: { id: document.id } });
  expect(await deleted.json()).toEqual({
    data: { documents: { deleteDocument: { deletedDocumentId: document.id, error: null } } },
  });
  const again = await ben.browser.graphql(DELETE, { input: { id: document.id } });
  expect(await again.json()).toEqual({
    data: {
      documents: {
        deleteDocument: { deletedDocumentId: null, error: { __typename: "NotFoundError" } },
      },
    },
  });
  const files = await orm.execute(sql`select id from files where id = ${rows[0]!.file_id}`);
  expect(files.rows).toEqual([]);
  expect((await ben.browser.get(`/api/documents/${document.id}`)).status).toBe(404);

  // A deleted document is gone to Admin, so its history lines are left out; only the owner sees them.
  const history = await ben.browser.graphql(HISTORY, { id: ana.id });
  expect(await history.json()).toMatchObject({
    data: {
      recordHistory: { edges: [] },
      employee: { history: { edges: [] } },
    },
  });
});

test("Ben creates a folder, uploads into it, sees it in Ana's categories, and cannot delete it while it holds the document", async ({
  env,
}) => {
  const { ben, ana } = await staff(env);

  const created = (await (
    await ben.browser.graphql(CREATE_FOLDER, {
      employeeId: ana.id,
      category: "contract",
      parentId: null,
      name: "2026",
    })
  ).json()) as {
    data: { documents: { createDocumentFolder: { folder: { id: string } } } };
  };
  const folder = created.data.documents.createDocumentFolder.folder;
  expect(created).toEqual({
    data: {
      documents: {
        createDocumentFolder: {
          folder: { id: folder.id, name: "2026", parentId: null },
          error: null,
        },
      },
    },
  });

  const uploaded = await ben.browser.post(
    `${uploadPath(ana.id, "Ana Silva contract.pdf")}&folderId=${folder.id}`,
    pdf,
  );
  expect(uploaded.status).toBe(201);
  const { document } = (await uploaded.json()) as {
    document: { id: string; folderId: string | null };
  };
  expect(document).toEqual({
    id: document.id,
    employeeId: ana.id,
    category: "contract",
    folderId: folder.id,
    name: "Ana Silva contract.pdf",
    sizeBytes: pdf.length,
    mimeType: "application/pdf",
    addedAt: expect.any(String) as unknown,
  });

  const listed = (await (
    await ben.browser.graphql(DOCUMENTS_WITH_FOLDERS, { id: ana.id })
  ).json()) as {
    data: { employee: { documents: { categories: unknown[] } } };
  };
  const { categories } = listed.data.employee.documents;
  expect(categories).toHaveLength(9);
  expect(categories[0]).toEqual({
    category: { key: "contract" },
    folders: [{ id: folder.id, name: "2026", parentId: null }],
    documents: [{ id: document.id, folderId: folder.id }],
    canAdd: true,
  });
  expect(categories[1]).toEqual({
    category: { key: "right_to_work" },
    folders: [],
    documents: [],
    canAdd: true,
  });

  const deleted = await ben.browser.graphql(DELETE_FOLDER, { id: folder.id });
  expect(await deleted.json()).toEqual({
    data: {
      documents: {
        deleteDocumentFolder: { error: { __typename: "ConflictError" } },
      },
    },
  });
});

test("renameDocument and moveDocument return the document; field errors come back as InvalidInputError", async ({
  env,
}) => {
  const { ben, ana } = await staff(env);
  const id = await upload(ben.browser, ana.id, "contract.pdf");

  const renamed = await ben.browser.graphql(RENAME, { input: { id, name: "Signed contract" } });
  const moved = await ben.browser.graphql(MOVE, { input: { id, category: "other" } });
  const unnamed = await ben.browser.graphql(RENAME, { input: { id, name: " " } });
  const misplaced = await ben.browser.graphql(MOVE, { input: { id, category: "policies" } });

  expect(await renamed.json()).toEqual({
    data: {
      documents: {
        renameDocument: {
          document: { id, name: "Signed contract", category: { key: "contract" } },
          error: null,
        },
      },
    },
  });
  expect(await moved.json()).toEqual({
    data: {
      documents: {
        moveDocument: {
          document: { id, name: "Signed contract", category: { key: "other", name: "Other" } },
          error: null,
        },
      },
    },
  });
  expect(await unnamed.json()).toEqual({
    data: {
      documents: {
        renameDocument: {
          document: null,
          error: {
            __typename: "InvalidInputError",
            fields: [{ field: "name", code: "name_required" }],
          },
        },
      },
    },
  });
  expect(await misplaced.json()).toEqual({
    data: {
      documents: {
        moveDocument: {
          document: null,
          error: {
            __typename: "InvalidInputError",
            fields: [{ field: "category", code: "unknown_category" }],
          },
        },
      },
    },
  });
});

test("Employee.documents is null for an employee whose grants do not reach, and a rename answers NotFoundError", async ({
  env,
}) => {
  const { ben, ana } = await staff(env);
  const priya = await signInEmployee(env, "Priya");
  const id = await upload(ben.browser, ana.id, "contract.pdf");

  const listed = await priya.browser.graphql(DOCUMENTS, { id: ana.id });
  const renamed = await priya.browser.graphql(RENAME, { input: { id, name: "Mine" } });

  expect(await listed.json()).toEqual({ data: { employee: { documents: null } } });
  expect(await renamed.json()).toEqual({
    data: {
      documents: {
        renameDocument: { document: null, error: { __typename: "NotFoundError" } },
      },
    },
  });
});

test("a 12 MB file and an .exe are refused with a field error", async ({ env }) => {
  const { ben, ana } = await staff(env);

  const large = await ben.browser.postWithOpenBody(
    uploadPath(ana.id, "large.pdf"),
    12 * 1024 * 1024,
  );
  const exe = await ben.browser.post(uploadPath(ana.id, "tool.exe"), Buffer.from("MZ"));

  expect(large.status).toBe(413);
  expect(await large.json()).toEqual({
    error: "This file is larger than 10 MB.",
    code: "too_large",
  });
  expect(exe.status).toBe(400);
  expect(await exe.json()).toEqual({
    error: "Add a PDF, PNG, JPEG, HEIC, DOCX, XLSX or TXT file.",
    code: "unsupported_file",
    field: "file",
  });
});

test("Ana downloads her own contract; Priya (another employee), no session, Ben acting as Ana, and an agent token fail", async ({
  env,
}) => {
  const { ben, ana } = await staff(env);
  const priya = await signInEmployee(env, "Priya");
  const id = await upload(ben.browser, ana.id, "contract.pdf");
  const url = `${env.url}/api/documents/${id}`;
  const { secret } = await agentToken(ben.browser);

  const asAna = await ana.browser.get(`/api/documents/${id}`);
  const asPriya = await priya.browser.get(`/api/documents/${id}`);
  const anonymous = await fetch(url);
  const withToken = await fetch(url, { headers: { authorization: `Bearer ${secret}` } });
  const acting = await ben.browser.post("/api/auth/act-as", { employeeId: ana.id });
  expect(acting.status).toBe(200);
  const actingAsAna = await ben.browser.get(`/api/documents/${id}`);

  expect([asAna, asPriya, anonymous, actingAsAna, withToken].map(({ status }) => status)).toEqual([
    200, 404, 401, 404, 401,
  ]);
});

test("a cross-origin upload is refused", async ({ env }) => {
  const { ben, ana } = await staff(env);

  const response = await ben.browser.post(uploadPath(ana.id, "contract.pdf"), pdf, {
    origin: "https://other.example.com",
  });

  expect(response.status).toBe(401);
  const orm = databaseFor(env);
  expect((await orm.execute(sql`select id from documents`)).rows).toEqual([]);
});

function uploadPath(employeeId: string, fileName: string, category = "contract"): string {
  return `/api/documents?${new URLSearchParams({ employeeId, category, fileName }).toString()}`;
}

async function upload(browser: Browser, employeeId: string, fileName: string): Promise<string> {
  const response = await browser.post(uploadPath(employeeId, fileName), pdf);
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

/** Ben Okafor, an admin, and Ana Silva, who holds only Employee; both signed in. */
async function staff(env: TestEnv) {
  await env.seed.owner();
  const credentials = { email: "ben@example.com", password: TEST_OWNER.password };
  const benUser = await env.seed.user({ ...credentials, permissionProfiles: ["ADMIN"] });
  const benEmployee = await env.seed.employee({
    firstName: "Ben",
    lastName: "Okafor",
    userId: benUser.id,
  });
  const { browser } = await env.signIn(credentials);
  const ana = await signInEmployee(env, "Ana");
  return { ben: { id: benEmployee.id, browser }, ana };
}
