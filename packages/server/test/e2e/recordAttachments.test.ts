import { sql } from "drizzle-orm";
import { seedItem } from "@getbroccoli/module-example/testing";
import { todayInLondon } from "@getbroccoli/sdk/dates";
import {
  type Browser,
  type TestEnv,
  callMcpTool,
  connectAgent,
  databaseFor,
  expect,
  exampleTest as test,
  openItems,
  registerAgentClient,
  signInEmployee,
  startScreenRun,
  submitScreenRunResult,
} from "#test/support";

const type = "acme.example.Item";
const pdf = Buffer.from("%PDF-1.7\n");
const list = `query($id: ID!) {
  recordAttachments(recordType: "acme.example.Item", recordId: $id) {
    canChange
    attachments { edges { node { id name sizeBytes mimeType opensInline url addedBy { kind email } } } }
  }
}`;
const remove = `mutation($id: ID!) {
  records { deleteAttachment(input: { id: $id }) { error { __typename } historyLine { operation } } }
}`;

test("the picked item lets a Coordinator attach and delete a PDF and its assignee download it", async ({
  env,
}) => {
  const { ana, sam, item } = await itemForSam(env);
  const picked = await pickItem(ana.browser, item);
  const created = await ana.browser.post(uploadPath(picked), pdf);
  expect(created.status).toBe(201);
  const { attachment } = (await created.json()) as { attachment: { id: string; url: string } };
  const expected = {
    id: attachment.id,
    url: `/api/record-attachments/${attachment.id}`,
    name: "plan.pdf",
    sizeBytes: pdf.length,
    mimeType: "application/pdf",
  };
  expect(attachment).toMatchObject({ ...expected, addedAt: expect.any(String) as unknown });
  const readerItem = await pickItem(sam.browser, item);
  for (const [browser, id, canChange] of [
    [ana.browser, picked, true],
    [sam.browser, readerItem, false],
  ] as const) {
    const response = await browser.graphql(list, { id });
    expect(await response.json()).toEqual({
      data: {
        recordAttachments: {
          canChange,
          attachments: {
            edges: [
              {
                node: {
                  ...expected,
                  opensInline: true,
                  addedBy: { kind: "SIGNED_IN_USER", email: "ana@example.com" },
                },
              },
            ],
          },
        },
      },
    });
  }
  const download = await sam.browser.get(attachment.url);
  expect(download.status).toBe(200);
  expect(Object.fromEntries(download.headers)).toMatchObject({
    "content-type": "application/pdf",
    "content-disposition": 'inline; filename="plan.pdf"',
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox; frame-ancestors 'self'",
    "cross-origin-resource-policy": "same-origin",
  });
  expect(Buffer.from(await download.arrayBuffer())).toEqual(pdf);

  const deleted = await ana.browser.graphql(remove, { id: attachment.id });
  expect(await deleted.json()).toEqual({
    data: { records: { deleteAttachment: { error: null, historyLine: { operation: "UPDATED" } } } },
  });
  expect((await sam.browser.get(attachment.url)).status).toBe(404);
  const history = await sam.browser.graphql(
    `query($id: ID!) {
    recordHistory(recordType: "acme.example.Item", recordId: $id) {
      edges { node { operation author { email } cause { kind } changes { field oldValue newValue } } }
    }
  }`,
    { id: readerItem },
  );
  expect(await history.json()).toEqual({
    data: {
      recordHistory: {
        edges: [
          { field: "attachments", oldValue: "plan.pdf", newValue: null },
          { field: "attachments", oldValue: null, newValue: "plan.pdf" },
        ].map((change) => ({
          node: {
            operation: "UPDATED",
            author: { email: "ana@example.com" },
            cause: { kind: "EDITED_DIRECTLY" },
            changes: [change],
          },
        })),
      },
    },
  });
});

test.for([
  {
    name: "plan.png",
    bytes: Buffer.from("89504e470d0a1a0a", "hex"),
    opensInline: true,
    disposition: "inline",
  },
  {
    name: "plan.txt",
    bytes: Buffer.from("Review the plan."),
    opensInline: false,
    disposition: "attachment",
  },
])(
  "reports opensInline as $opensInline and serves $name as $disposition",
  async ({ name, bytes, opensInline, disposition }, { env }) => {
    const { ana, sam, item } = await itemForSam(env);
    const created = await ana.browser.post(uploadPath(item, name), bytes);
    expect(created.status).toBe(201);
    const { attachment } = (await created.json()) as { attachment: { id: string; url: string } };

    const response = await sam.browser.graphql(list, { id: item });
    expect(await response.json()).toMatchObject({
      data: {
        recordAttachments: {
          attachments: { edges: [{ node: { id: attachment.id, opensInline } }] },
        },
      },
    });

    const download = await sam.browser.get(attachment.url);
    expect(download.status).toBe(200);
    expect(download.headers.get("content-disposition")).toBe(`${disposition}; filename="${name}"`);
  },
);

test("Ben's board and attachment routes reveal only his own item", async ({ env }) => {
  const { ana, item, orm } = await itemForSam(env);
  const ben = await signInEmployee(env, "Ben");
  const { screenRun } = await startScreenRun(ben.browser);
  const { root, elements } = screenRun!.page.specJson;
  const board = elements[root]!.children.map((key) => elements[key]).find(
    (child) => child?.type === "RecordList",
  )!;
  const date = board.props.filter.find(({ field }) => field === "date")!;
  const other = await seedItem(orm, {
    reference: "I-2",
    date: todayInLondon(),
    assigneeId: ben.id,
  });
  const rows = await ben.browser.graphql(
    `query($type: ID!, $filter: [RecordFieldFilter!]!) {
    records(recordType: $type, filter: $filter) { edges { node { id } } }
  }`,
    {
      type: board.props.recordType,
      filter: [{ field: date.field, fromJson: date.from, toJson: date.to }],
    },
  );
  expect(await rows.json()).toEqual({ data: { records: { edges: [{ node: { id: other } }] } } });

  const created = await ana.browser.post(uploadPath(item), pdf);
  expect(created.status).toBe(201);
  const { attachment } = (await created.json()) as { attachment: { id: string; url: string } };
  const unknown = await ben.browser.get(
    "/api/record-attachments/018dd238-f8b2-7000-8000-000000000001",
  );
  const hidden = await ben.browser.get(attachment.url);
  expect(unknown.status).toBe(404);
  expect(hidden.status).toBe(404);
  expect(await hidden.json()).toEqual(await unknown.json());
  const refused = await ben.browser.graphql(list, { id: item });
  expect(await refused.json()).toMatchObject({
    data: null,
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });
  const deletion = await ben.browser.graphql(remove, { id: attachment.id });
  expect(await deletion.json()).toEqual({
    data: {
      records: { deleteAttachment: { error: { __typename: "NotFoundError" }, historyLine: null } },
    },
  });
});

test.for([
  {
    name: "oversized file",
    viewer: "ana",
    filename: "plan.pdf",
    length: 10 * 1024 * 1024 + 1,
    status: 413,
    code: "too_large",
    error: "This file is larger than 10 MB.",
  },
  {
    name: "unreadable item",
    viewer: "ben",
    filename: "plan.pdf",
    length: 42,
    status: 404,
    code: "not_found",
    error: "Record not found.",
  },
  {
    name: "read-only assignee",
    viewer: "sam",
    filename: "plan.pdf",
    length: 42,
    status: 403,
    code: "forbidden",
    error: "You cannot change attachments on this record.",
  },
  {
    name: "unsupported extension",
    viewer: "ana",
    filename: "plan.svg",
    length: 42,
    status: 400,
    code: "unsupported_file",
    error: "This file type is not accepted.",
  },
] as const)(
  "refuses a $name before the request body finishes",
  async ({ viewer, filename, length, status, code, error }, { env }) => {
    const { ana, sam, item } = await itemForSam(env);
    const caller =
      viewer === "ben" ? await signInEmployee(env, "Ben") : viewer === "sam" ? sam : ana;
    const response = await caller.browser.postWithOpenBody(uploadPath(item, filename), length);
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error, code });
  },
);

test("a cross-origin upload cannot use a Coordinator's session", async ({ env }) => {
  const { ana, item } = await itemForSam(env);
  const response = await ana.browser.post(uploadPath(item), pdf, {
    origin: "https://other.example.com",
  });
  expect(response.status).toBe(401);
});

test("refuses an encoded file body", async ({ env }) => {
  const { ana, item } = await itemForSam(env);
  const response = await ana.browser.post(uploadPath(item), pdf, {
    "content-encoding": "gzip",
  });
  expect(response.status).toBe(415);
  expect(await response.json()).toEqual({
    code: "encoded_body",
    error: "Upload the file without compression.",
  });
});

test("a connected agent's upload command adds a file once and keeps its ticket out of activity", async ({
  env,
}) => {
  const { ana, item, orm } = await itemForSam(env);
  const clientId = await registerAgentClient(env, "Attachment agent");
  const agent = await connectAgent(env, ana.browser, {
    clientId,
    scope: "broccoli:read broccoli:write offline_access",
  });
  const result = await callMcpTool(env, agent.accessToken, "example_attach_file", {
    recordId: item,
    fileName: "plan.pdf",
  });
  expect(result.status).toBe(200);
  const {
    result: { structuredContent: link },
  } = (await result.json()) as {
    result: { structuredContent: { uploadUrl: string; command: string } };
  };
  expect(link.uploadUrl).toBe(env.url + "/api/record-attachments/by-link");
  const ticket = /\\n' '([^']+)' \| curl/.exec(link.command)?.[1];
  if (!ticket) throw new Error("Missing upload ticket in command");
  expect(link.command.replaceAll(/["']/g, "").includes("--data-binary @plan.pdf ")).toBe(true);
  const request = { method: "POST", headers: { authorization: "Bearer " + ticket }, body: pdf };
  expect((await fetch(link.uploadUrl, request)).status).toBe(201);
  const retry = await fetch(link.uploadUrl, request);
  expect(retry.status).toBe(401);
  expect(await retry.json()).toEqual({
    code: "LINK_REFUSED",
    error: "This upload link has expired or was already used.",
  });
  const calls = await orm.execute(
    sql`select row_to_json(a)::text as activity from agent_activity a where tool='example_attach_file'`,
  );
  expect(calls.rows).toHaveLength(1);
  expect(calls.rows.some((r) => String(r.activity).includes(ticket))).toBe(false);
});

async function itemForSam(env: TestEnv) {
  await env.seed.owner();
  const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
  const sam = await signInEmployee(env, "Sam");
  const orm = databaseFor(env);
  const item = await seedItem(orm, { reference: "I-1", date: todayInLondon(), assigneeId: sam.id });
  return { ana, sam, orm, item };
}

function uploadPath(id: string, name = "plan.pdf") {
  return `/api/record-attachments?${new URLSearchParams({ recordType: type, recordId: id, name }).toString()}`;
}

async function pickItem(browser: Browser, id: string) {
  const screenRunId = await openItems(browser);
  const { screenRun, error } = await submitScreenRunResult(browser, {
    screenRunId,
    visit: 1,
    result: "open",
    stateJson: { selected: { itemId: id } },
  });
  expect(error).toBeNull();
  const { page } = screenRun as {
    page: {
      stepKey: string;
      specJson: { root: string; elements: Record<string, { children: string[] }> };
      stateJson: { steps: { board: { values: { itemId: string } } } };
    };
  };
  expect(page.stepKey).toBe("item");
  const spec = page.specJson;
  expect(spec.elements[spec.root]!.children).toContain("attachments");
  expect(spec.elements.attachments).toMatchObject({
    type: "Attachments",
    props: { recordType: type, recordId: { $state: "/steps/board/values/itemId" } },
  });
  const picked = page.stateJson.steps.board.values.itemId;
  expect(picked).toBe(id);
  return picked;
}
