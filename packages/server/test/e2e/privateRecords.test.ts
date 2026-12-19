import type { TestEnv } from "@getbroccoli/api/testing";

import {
  type Browser,
  callMcpTool,
  connectAgent,
  expect,
  exampleTest as test,
  registerAgentClient,
  signInEmployee,
  uploadPath,
} from "#test/support";

const reads = `query($id: ID!) {
  records(recordType: "acme.example.Item") { edges { node { id } } }
  searched: records(recordType: "acme.example.Item", search: "Laptop") { edges { node { id } } }
  recordGroups(recordType: "acme.example.Item", field: "status") { count }
  recordsByIds(recordType: "acme.example.Item", ids: [$id]) { id }
}`;
const ownItems = `{ records(recordType: "acme.example.Item") { edges { node { id } } } }`;
const history = `query($id: ID!) {
  recordHistory(recordType: "acme.example.Item", recordId: $id) { edges { node { operation } } }
}`;
const attachments = `query($id: ID!) {
  recordAttachments(recordType: "acme.example.Item", recordId: $id) {
    canChange attachments { edges { node { id name } } }
  }
}`;

test("a report's unshared item stays hidden from their manager until the owner shares it", async ({
  env,
}) => {
  const { owner, assignee, item } = await unsharedItem(env);
  const manager = await signInEmployee(env, "Mia");
  await env.seed.manager(item.reportId, manager.id);
  const pdf = Buffer.from("%PDF-1.7\n");
  const uploaded = await assignee.post(uploadPath(item.id), pdf);
  expect(uploaded.status).toBe(201);
  const { attachment } = (await uploaded.json()) as { attachment: { id: string; url: string } };

  expect(await json(manager.browser, reads, { id: item.id })).toEqual({
    data: {
      records: { edges: [] },
      searched: { edges: [] },
      recordGroups: [],
      recordsByIds: [],
    },
  });
  for (const query of [history, attachments]) {
    expect(await json(manager.browser, query, { id: item.id })).toMatchObject({
      data: null,
      errors: [{ extensions: { code: "FORBIDDEN" } }],
    });
  }

  await callAction(owner, "acme.example.shareItem", { itemId: item.id });

  const row = { node: { id: item.id } };
  expect(await json(manager.browser, reads, { id: item.id })).toEqual({
    data: {
      records: { edges: [row] },
      searched: { edges: [row] },
      recordGroups: [{ count: 1 }],
      recordsByIds: [{ id: item.id }],
    },
  });
  expect(await json(manager.browser, history, { id: item.id })).toEqual({
    data: {
      recordHistory: {
        edges: ["UPDATED", "UPDATED", "CREATED"].map((operation) => ({ node: { operation } })),
      },
    },
  });
  expect(await json(manager.browser, attachments, { id: item.id })).toEqual({
    data: {
      recordAttachments: {
        canChange: false,
        attachments: { edges: [{ node: { id: attachment.id, name: "plan.pdf" } }] },
      },
    },
  });
  const download = await manager.browser.get(attachment.url);
  expect(download.status).toBe(200);
  expect(Buffer.from(await download.arrayBuffer())).toEqual(pdf);
});

test("a manager's read-only agent reads a report's unshared item only once it is shared", async ({
  env,
}) => {
  const { owner, item } = await unsharedItem(env);
  const manager = await signInEmployee(env, "Mia");
  await env.seed.manager(item.reportId, manager.id);
  const clientId = await registerAgentClient(env, "Reading agent");
  const agent = await connectAgent(env, manager.browser, {
    clientId,
    scope: "broccoli:read offline_access",
  });
  const read = async () =>
    (await callMcpTool(env, agent.accessToken, "example_read_item", { recordId: item.id })).json();

  expect(await read()).toMatchObject({
    result: { isError: true, _meta: { "broccoli/errorCode": "NOT_FOUND" } },
  });

  await callAction(owner, "acme.example.shareItem", { itemId: item.id });

  expect(await read()).toMatchObject({
    result: { structuredContent: { id: item.id, title: "Laptop", assetName: null } },
  });
});

test("an employee's read-only agent cannot read an unshared item after its assignee is deleted", async ({
  env,
}) => {
  const { owner, item } = await unsharedItem(env);
  const employee = await signInEmployee(env, "Mia");
  const clientId = await registerAgentClient(env, "Reading agent");
  const agent = await connectAgent(env, employee.browser, {
    clientId,
    scope: "broccoli:read offline_access",
  });

  const removed = await owner.graphql(
    `mutation($input: EmployeeDeleteInput!) {
      employees { delete(input: $input) { deletedEmployeeId error { __typename } } }
    }`,
    { input: { id: item.reportId } },
  );
  expect(await removed.json()).toMatchObject({
    data: { employees: { delete: { deletedEmployeeId: item.reportId, error: null } } },
  });

  const read = await callMcpTool(env, agent.accessToken, "example_read_item", {
    recordId: item.id,
  });
  expect(await read.json()).toMatchObject({
    result: { isError: true, _meta: { "broccoli/errorCode": "NOT_FOUND" } },
  });
});

test("a Coordinator's connected agent reaches an unshared item only once it is shared", async ({
  env,
}) => {
  const { owner, item } = await unsharedItem(env);
  const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
  const clientId = await registerAgentClient(env, "Attachment agent");
  const agent = await connectAgent(env, ana.browser, {
    clientId,
    scope: "broccoli:read broccoli:write offline_access",
  });
  const attach = () =>
    callMcpTool(env, agent.accessToken, "example_attach_file", {
      recordId: item.id,
      fileName: "plan.pdf",
    });

  expect(await (await attach()).json()).toMatchObject({
    result: { isError: true, _meta: { "broccoli/errorCode": "NOT_FOUND" } },
  });

  await callAction(owner, "acme.example.shareItem", { itemId: item.id });

  const shared = (await (await attach()).json()) as {
    result: { isError?: boolean; structuredContent: { uploadUrl: string } };
  };
  expect(shared.result.isError).toBeUndefined();
  expect(shared.result.structuredContent.uploadUrl).toBe(
    env.url + "/api/record-attachments/by-link",
  );
});

/** An Item owner's unshared item, created through the page action, and the signed-in owner. */
async function unsharedItem(env: TestEnv) {
  const { browser: owner } = await env.signInAsOwner();
  const report = await signInEmployee(env, "Rae", ["acme.example.ITEM_OWNER"]);
  await callAction(report.browser, "acme.example.createItem", { reference: "Laptop" });
  const own = (await json(report.browser, ownItems, {})) as {
    data: { records: { edges: { node: { id: string } }[] } };
  };
  expect(own.data.records.edges).toHaveLength(1);
  return {
    owner,
    assignee: report.browser,
    item: { id: own.data.records.edges[0]!.node.id, reportId: report.id },
  };
}

async function callAction(browser: Browser, action: string, valuesJson: object) {
  const response = await browser.graphql(
    `mutation($input: AppPageCallInput!) {
      appPages { call(input: $input) { error { __typename } } }
    }`,
    { input: { action, valuesJson } },
  );
  expect(await response.json()).toEqual({ data: { appPages: { call: { error: null } } } });
}

async function json(browser: Browser, query: string, variables: Record<string, unknown>) {
  return (await browser.graphql(query, variables)).json();
}
