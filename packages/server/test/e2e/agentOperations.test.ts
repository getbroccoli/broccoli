import { randomUUID } from "node:crypto";

import {
  approvalRequest,
  approvalService,
  approvalToday,
  type Browser,
  callMcpMethod,
  callMcpTool,
  connectAgent,
  databaseFor,
  expect,
  type McpToolResult,
  registerAgentClient,
  signedIn,
  signInEmployee,
  taskService,
  test,
  type TestEnv,
  toolResultOf,
  transactWithApprovals,
} from "#test/support";

test("an agent finds, reads and changes its person's expense", async ({ env }) => {
  await env.signInAsOwner();
  const { browser } = await signInEmployee(env, "Amira");
  const meals = await categoryId(browser, "Meals");
  const id = await recordExpense(browser, meals);
  const agent = await connectedAgent(env, browser);

  const found = await agent("find_operations", { query: "expenses.update" });
  const read = await agent("run_read", {
    operation: "expense",
    values: { id },
    fields: "merchant spendDate",
  });
  const changed = await agent("run_write", {
    operation: "expenses.update",
    values: {
      id,
      spendDate: "2026-12-10",
      merchant: "Pret",
      lines: [{ categoryId: meals, amount: "14.50", vatRate: "STANDARD_20" }],
    },
    fields: "expense { merchant total { minor } }",
  });

  expect(found.structuredContent).toMatchObject({
    operations: [{ operation: "expenses.update", kind: "write" }],
  });
  expect(read.structuredContent).toEqual({
    result: { id, merchant: "Greggs", spendDate: "2026-12-10" },
  });
  expect(changed.structuredContent).toMatchObject({
    result: { expense: { id, merchant: "Pret", total: { minor: "1450" } }, error: null },
  });
});

test("an inventory manager's agent hands out an asset, and an employee's is refused", async ({
  env,
}) => {
  await env.seed.owner();
  const manager = await signInEmployee(env, "Ida", ["inventory.MANAGER"]);
  const sam = await signInEmployee(env, "Sam");
  const managersAgent = await connectedAgent(env, manager.browser);
  const samsAgent = await connectedAgent(env, sam.browser);
  const model = await createdBy(managersAgent, "inventory.Model", {
    name: "MacBook Pro 14",
    manufacturer: "Apple",
    category: ELECTRONIC_DEVICE,
  });
  const assetId = await createdBy(managersAgent, "inventory.Asset", { model });
  const handOut = {
    operation: "inventory.handOut",
    values: { assetId, holder: sam.id, conditionOut: "GOOD" },
  };

  const refused = await samsAgent("run_write", handOut);
  const handedOut = await managersAgent("run_write", handOut);

  expect(refused.isError).toBe(true);
  expect(handedOut.isError).toBeUndefined();
  const held = await samsAgent("inventory_list_my_assets", {});
  expect(held.structuredContent).toMatchObject({ assets: [{ holder: { id: sam.id } }] });
});

test("an agent changes its person's bank details, but not a colleague's", async ({ env }) => {
  await env.seed.owner();
  const aisha = await signInEmployee(env, "Aisha");
  const tom = await signInEmployee(env, "Tom");
  const agent = await connectedAgent(env, aisha.browser);
  const account = { accountName: "Aisha Begum", sortCode: "20-15-75", accountNumber: "31261234" };

  const own = await agent("run_write", {
    operation: "employees.setBankAccount",
    values: { id: aisha.id, account },
    fields: "employee { bankDetails { account { accountNumber } } }",
  });
  const colleagues = await agent("run_write", {
    operation: "employees.setBankAccount",
    values: { id: tom.id, account },
  });

  expect(own.structuredContent).toMatchObject({
    result: {
      employee: { id: aisha.id, bankDetails: { account: { accountNumber: "31261234" } } },
      error: null,
    },
  });
  expect(colleagues.isError).toBe(true);
});

test("an agent approves its person's requests and is told which it could not", async ({ env }) => {
  const { managersAgent, requestersAgent, taskId } = await requestedApproval(env);
  const unknownId = randomUUID();
  const approve = { operation: "tasks.approve", values: { ids: [taskId, unknownId] } };

  const refused = await requestersAgent("run_write", approve);
  const approved = await managersAgent("run_write", approve);

  expect(refused.isError).toBe(true);
  expect(approved.isError).toBeUndefined();
  expect(approved.structuredContent).toMatchObject({
    result: { decidedIds: [taskId], failed: [{ taskId: unknownId }], error: null },
  });
});

test("a read-only agent reads with run_read and can't write", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const accessToken = await accessTokenOf(env, browser, "broccoli:read offline_access");
  const write = { operation: "company.update", values: {} };

  const viaRead = await toolResultOf(await callMcpTool(env, accessToken, "run_read", write));
  const viaWrite = await callMcpTool(env, accessToken, "run_write", write);

  expect(viaRead).toMatchObject({
    isError: true,
    content: [{ text: "company.update is a write. Use run_write. Refused, nothing changed." }],
  });
  expect(viaWrite.status).toBe(403);
});

test("an operation that doesn't exist is answered with the closest ones", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const agent = await connectedAgent(env, browser);

  const refused = await agent("run_write", { operation: "inventory.giveAsset", values: {} });

  expect(refused).toMatchObject({
    isError: true,
    content: [{ text: expect.stringMatching(/Closest: .*inventory\.handOut/) as unknown }],
  });
});

test("a search answers with a line for each operation", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const agent = await connectedAgent(env, browser);

  const searched = await agent("find_operations", { query: "list assets" });

  expect(searched.structuredContent).toMatchObject({
    operations: expect.arrayContaining([
      {
        operation: "records",
        kind: "read",
        description: 'Reads Assets, with recordType "inventory.Asset".',
      },
    ]) as unknown,
  });
});

test("names with commas between them answer with their values and types", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const agent = await connectedAgent(env, browser);

  const named = await agent("find_operations", { query: "inventory.handOut, records" });

  expect(named.structuredContent).toEqual({
    operations: [
      expect.objectContaining({
        operation: "inventory.handOut",
        values: expect.anything() as unknown,
      }),
      expect.objectContaining({ operation: "records", returns: expect.any(String) as unknown }),
    ],
  });
});

test("words that are also operations' names are searched for", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const agent = await connectedAgent(env, browser);

  const searched = await agent("find_operations", { query: "import employees" });

  expect(searched.structuredContent).toMatchObject({
    operations: expect.arrayContaining([
      expect.objectContaining({ operation: "imports.addFile" }),
    ]) as unknown,
  });
});

test("names past what a client shows of one answer come with their line alone", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const agent = await connectedAgent(env, browser);

  const named = await agent("find_operations", {
    query: "employees, records, employees.update, employees.invite, employees.publishTerms",
  });

  const { operations } = named.structuredContent as { operations: { values?: unknown }[] };
  expect(operations.at(0)).toHaveProperty("values");
  expect(operations.at(-1)).not.toHaveProperty("values");
  expect(JSON.stringify(operations).length).toBeLessThan(20_000);
});

test("an agent finds the file operations by a person's words", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const agent = await connectedAgent(env, browser);
  const foundBy = async (query: string) => {
    const { operations } = (await agent("find_operations", { query })).structuredContent as {
      operations: { operation: string }[];
    };
    return operations.map(({ operation }) => operation);
  };

  expect
    .soft(await foundBy("import a spreadsheet"))
    .toEqual(
      expect.arrayContaining([
        "recordImports.readFile",
        "recordImports.review",
        "recordImports.create",
      ]),
    );
  expect.soft(await foundBy("export a spreadsheet")).toContain("recordExports.download");
  expect.soft(await foundBy("change my profile picture")).toContain("employees.setAvatar");
  expect.soft(await foundBy("upload a photo of someone")).toContain("employees.setAvatar");
  expect.soft(await foundBy("attach a receipt")).toContain("recordAttachments.add");
  expect.soft(await foundBy("upload our staff list")).toContain("imports.addFile");
  expect.soft(await foundBy("upload a contract")).toContain("documents.upload");
});

test("an agent token neither sees nor runs the app's operations", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const secret = await createAgentToken(browser);

  const listed = await callMcpMethod(env, secret, "tools/list");
  const { result } = (await listed.json()) as { result: { tools: { name: string }[] } };
  const names = result.tools.map(({ name }) => name);
  expect(names).toContain("who_am_i");

  for (const tool of ["find_operations", "run_read", "run_write"]) {
    expect(names).not.toContain(tool);
    const response = await callMcpTool(env, secret, tool, {
      operation: "company",
      query: "company",
    });
    expect(response.status, tool).toBe(403);
  }
});

test("activity names the operation an agent ran, its outcome and nothing it sent", async ({
  env,
}) => {
  const { browser } = await env.signInAsOwner();
  const agent = await connectedAgent(env, browser);

  await agent("run_read", { operation: "company", fields: "name" });
  await agent("run_read", { operation: "employee", values: { id: "secret-31261234" } });
  await agent("run_read", { operation: "payroll-31261234" });
  await agent("run_read", { operation: "company", fields: "secret31261234" });

  const response = await browser.graphql(
    `{ myAgentActivity { edges { node { tool outcome readOnly } } } }`,
  );
  const activity = await response.json();
  expect(activity).toEqual({
    data: {
      myAgentActivity: {
        edges: [
          { node: { tool: "company", outcome: "MISTAKE_IN_AGENT_CALL", readOnly: false } },
          { node: { tool: "run_read", outcome: "MISTAKE_IN_AGENT_CALL", readOnly: false } },
          { node: { tool: "employee", outcome: "ANSWERED_BY_BROCCOLI", readOnly: true } },
          { node: { tool: "company", outcome: "ANSWERED_BY_BROCCOLI", readOnly: true } },
        ],
      },
    },
  });
});

/** Electronic device, the seeded category a laptop belongs to. */
const ELECTRONIC_DEVICE = "c644eef3-1679-48eb-83f7-9baf79e9a004";
const READ_AND_WRITE = "broccoli:read broccoli:write offline_access";

type Agent = (tool: string, input: Record<string, unknown>) => Promise<McpToolResult>;

async function connectedAgent(env: TestEnv, browser: Browser): Promise<Agent> {
  const accessToken = await accessTokenOf(env, browser, READ_AND_WRITE);
  return async (tool, input) => toolResultOf(await callMcpTool(env, accessToken, tool, input));
}

async function accessTokenOf(env: TestEnv, browser: Browser, scope: string) {
  const clientId = await registerAgentClient(env, "Test agent");
  return (await connectAgent(env, browser, { clientId, scope })).accessToken;
}

/** Creates a record as the agent's person, and returns its id. */
async function createdBy(agent: Agent, recordType: string, valuesJson: object): Promise<string> {
  const { structuredContent } = await agent("run_write", {
    operation: "records.create",
    values: { recordType, valuesJson },
    fields: "record { id }",
  });
  const { result } = structuredContent as { result: { record: { id: string } } };
  return result.record.id;
}

async function categoryId(browser: Browser, name: string): Promise<string> {
  const response = await browser.graphql(`{ expenseCategories { id name } }`);
  const { data } = (await response.json()) as {
    data: { expenseCategories: { id: string; name: string }[] };
  };
  return data.expenseCategories.find((category) => category.name === name)!.id;
}

async function recordExpense(browser: Browser, category: string): Promise<string> {
  const response = await browser.graphql(
    `mutation Create($input: ExpenseCreateInput!) {
      expenses { create(input: $input) { expense { id } } }
    }`,
    {
      input: {
        spendDate: "2026-12-10",
        merchant: "Greggs",
        lines: [{ categoryId: category, amount: "12.00", vatRate: "STANDARD_20" }],
      },
    },
  );
  const { data } = (await response.json()) as {
    data: { expenses: { create: { expense: { id: string } } } };
  };
  return data.expenses.create.expense.id;
}

/** Olu's agent holds the task to approve Sam's request. */
async function requestedApproval(env: TestEnv) {
  await env.seed.owner();
  const olu = await signInEmployee(env, "Olu");
  const sam = await signInEmployee(env, "Sam");
  await env.seed.manager(sam.id, olu.id);
  const orm = databaseFor(env);
  await transactWithApprovals(orm, { today: approvalToday })((tx) =>
    approvalService(orm).trusted(tx).requestApproval(approvalRequest(sam.id)),
  );
  const requester = signedIn(orm, { employeeId: sam.id, profiles: ["EMPLOYEE"] });
  const [task] = (await taskService(orm).listMyTasks(requester)).waitingOnOthers;
  return {
    managersAgent: await connectedAgent(env, olu.browser),
    requestersAgent: await connectedAgent(env, sam.browser),
    taskId: task!.id,
  };
}

async function createAgentToken(browser: Browser): Promise<string> {
  const response = await browser.graphql(
    `mutation Create($input: CreateAgentTokenInput!) {
      mcpAgents { createAgentToken(input: $input) { secret } }
    }`,
    { input: { name: "Factory", areas: [{ id: "timeOff", access: "READ_AND_WRITE" }] } },
  );
  const { data } = (await response.json()) as {
    data: { mcpAgents: { createAgentToken: { secret: string } } };
  };
  return data.mcpAgents.createAgentToken.secret;
}
