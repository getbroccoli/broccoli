import { todayInLondon } from "@getbroccoli/sdk/dates";
import { seedItem } from "@getbroccoli/module-example/testing";

import {
  connectedToolAgent,
  databaseFor,
  exampleTest as test,
  expect,
  ITEM_TYPE,
  setUpHandbookDocument,
  signInEmployee,
  uploadByLink,
} from "#test/support";

const ITEMS_CSV = Buffer.from("Reference,Points\nPump,3\nValve,lots");

test("each upload operation refuses a body one byte over its limit", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  await setUpHandbookDocument(browser);
  const employee = await env.seed.employee({ firstName: "Ana" });
  const item = await seedItem(databaseFor(env), {
    reference: "I-1",
    date: todayInLondon(),
    assigneeId: employee.id,
  });
  const agent = await connectedToolAgent(env, browser);
  const cases = [
    {
      operation: "recordAttachments.add",
      tool: "run_write",
      values: { recordType: ITEM_TYPE, recordId: item },
      file: "plan.pdf",
      mb: 10,
    },
    {
      operation: "documents.upload",
      tool: "run_write",
      values: { category: "handbook" },
      file: "handbook.pdf",
      mb: 10,
    },
    {
      operation: "employees.setAvatar",
      tool: "run_write",
      values: { employeeId: employee.id },
      file: "avatar.png",
      mb: 15,
    },
    {
      operation: "company.setLogo",
      tool: "run_write",
      values: {},
      file: "logo.png",
      mb: 5,
    },
    {
      operation: "imports.addFile",
      tool: "run_write",
      values: {},
      file: "staff.csv",
      mb: 5,
    },
    {
      operation: "recordImports.readFile",
      tool: "run_read",
      values: { recordType: ITEM_TYPE },
      file: "items.csv",
      mb: 5,
    },
    {
      operation: "recordImports.review",
      tool: "run_read",
      values: { recordType: ITEM_TYPE, mapping: { reference: 0 } },
      file: "items.csv",
      mb: 5,
    },
    {
      operation: "recordImports.create",
      tool: "run_write",
      values: { recordType: ITEM_TYPE, mapping: { reference: 0 } },
      file: "items.csv",
      mb: 5,
    },
  ] as const;

  for (const { operation, tool, values, file, mb } of cases) {
    const response = await uploadByLink(
      env,
      agent,
      tool,
      { operation, values, file: { name: file } },
      Buffer.alloc(mb * 1024 * 1024 + 1, "a"),
    );
    expect(response.status, operation).toBe(413);
    expect(await response.json(), operation).toEqual({
      error: `This file is larger than ${mb} MB.`,
      code: "TOO_LARGE",
    });
  }
});

test("document and staff uploads refuse CSV text named .pdf", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  await setUpHandbookDocument(browser);
  const agent = await connectedToolAgent(env, browser);
  const text = ITEMS_CSV.toString();

  const document = await agent("run_write", {
    operation: "documents.upload",
    values: { category: "handbook" },
    file: { name: "scan.pdf", text },
  });
  const staff = await agent("run_write", {
    operation: "imports.addFile",
    values: {},
    file: { name: "staff.pdf", text },
  });

  expect(document).toMatchObject({
    isError: true,
    content: [{ text: expect.stringContaining("file: file_content_mismatch") as unknown }],
  });
  expect(staff).toMatchObject({
    isError: true,
    content: [{ text: expect.stringContaining("file: unsupported_file") as unknown }],
  });
});

test("the 31st recordImports call in one minute is refused", async ({ env }) => {
  await env.seed.owner();
  const ida = await signInEmployee(env, "Ida", ["acme.example.ITEM_OWNER"]);
  const agent = await connectedToolAgent(env, ida.browser);
  const input = {
    operation: "recordImports.readFile",
    values: { recordType: ITEM_TYPE },
    file: { name: "items.csv", text: "Reference\nPump" },
  };
  for (let call = 1; call <= 30; call++) {
    const allowed = await agent("run_read", input);
    expect(allowed.isError, `call ${call}`).toBeUndefined();
  }

  const refused = await agent("run_read", input);

  expect(refused).toMatchObject({
    isError: true,
    content: [
      { text: expect.stringContaining("Too many files. Try again in a minute.") as unknown },
    ],
  });
});
