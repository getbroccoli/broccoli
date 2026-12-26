import {
  agentActivityOf,
  askFileLink,
  callMcpTool,
  connectedFileAgent,
  downloadFileOperation,
  expect,
  PNG,
  test,
  ticketOf,
  uploadFileOperation,
} from "#test/support";
import type { DownloadedFile, OperationFile } from "../../../core/files";

test("a call refuses an unknown value, an upload without a file and a download with one", async ({
  orm,
  seed,
}) => {
  const agent = await connectedFileAgent(orm, seed, [
    uploadFileOperation([]),
    downloadFileOperation(() => Promise.resolve(fileOf(Buffer.from("x")))),
  ]);

  const unknown = await agent.call("run_write", {
    operation: "files.upload",
    values: { extra: "nope" },
    file: { name: "notes.txt" },
  });
  const noFile = await agent.call("run_write", { operation: "files.upload", values: {} });
  const fileToDownload = await agent.call("run_read", {
    operation: "files.download",
    values: {},
    file: { name: "notes.txt" },
  });

  expect(unknown).toMatchObject({
    isError: true,
    content: [
      { type: "text", text: expect.stringContaining("extra: unrecognized_keys") as unknown },
    ],
  });
  expect(noFile).toMatchObject({
    isError: true,
    content: [
      {
        text: "files.upload takes a file. Give file.name, or file.name and file.text. Refused, nothing changed.",
      },
    ],
  });
  expect(fileToDownload).toMatchObject({
    isError: true,
    content: [{ text: "files.download takes no file. Refused, nothing changed." }],
  });
});

test("a file given with its folder is stored under its own name", async ({ orm, seed }) => {
  const stored: OperationFile[] = [];
  const agent = await connectedFileAgent(orm, seed, [uploadFileOperation(stored)]);
  const upload = { operation: "files.upload", values: {} };

  const { result, ticket } = await askFileLink(agent, "run_write", {
    ...upload,
    file: { name: "/home/ana/plan.pdf" },
  });
  await agent.useLink(ticket, Buffer.from("x"));
  await agent.call("run_write", { ...upload, file: { name: "C:\\lists\\items.csv", text: "x" } });

  expect(JSON.stringify(result)).toContain("--data-binary @/home/ana/plan.pdf");
  expect(stored.map(({ name }) => name)).toEqual(["plan.pdf", "items.csv"]);
});

test("activity shows no change for a link request and the operation for its use", async ({
  orm,
  seed,
}) => {
  const agent = await connectedFileAgent(orm, seed, [uploadFileOperation([])]);
  const { ticket } = await askFileLink(agent, "run_write", {
    operation: "files.upload",
    values: { note: "secret-value-31261234" },
    file: { name: "secret-name-31261234.pdf" },
  });

  const asked = await agentActivityOf(orm, agent.userId);
  await agent.useLink(ticket, Buffer.from("x"));
  const used = await agentActivityOf(orm, agent.userId);

  expect(asked).toHaveLength(1);
  expect(asked[0]).toMatchObject({
    tool: "run_write",
    outcome: "answered_by_broccoli",
    readOnly: true,
  });
  expect(used).toHaveLength(2);
  expect(used[0]).toMatchObject({
    tool: "files.upload",
    outcome: "answered_by_broccoli",
    readOnly: false,
  });
  const logged = JSON.stringify(used);
  expect(logged).not.toContain("secret-name-31261234.pdf");
  expect(logged).not.toContain("secret-value-31261234");
});

test("a read-only connection cannot get a write link and can download", async ({ orm, seed }) => {
  const bytes = Buffer.from("download bytes");
  const agent = await connectedFileAgent(
    orm,
    seed,
    [uploadFileOperation([]), downloadFileOperation(() => Promise.resolve(fileOf(bytes)))],
    { scopes: ["broccoli:read"] },
  );

  const write = await callMcpTool({ url: agent.url }, "any-token", "run_write", {
    operation: "files.upload",
    values: {},
    file: { name: "notes.txt" },
  });
  const download = await agent.call("run_read", {
    operation: "files.download",
    values: {},
  });
  const response = await agent.useLink(ticketOf(download));

  expect(write.status).toBe(403);
  expect(write.headers.get("www-authenticate")).toContain("insufficient_scope");
  expect(download.isError).toBeUndefined();
  expect(download.structuredContent).toMatchObject({
    result: { name: "report.bin", mimeType: "application/octet-stream", sizeBytes: bytes.length },
  });
  expect(response.status).toBe(200);
  expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
});

test("a download call answers short text and a small image, and a large file as a link only", async ({
  orm,
  seed,
}) => {
  let current: DownloadedFile = fileOf(Buffer.from("hello"), "notes.txt", "text/plain");
  const agent = await connectedFileAgent(orm, seed, [
    downloadFileOperation(() => Promise.resolve(current)),
  ]);

  const text = await agent.call("run_read", { operation: "files.download", values: {} });
  current = { name: "receipt.png", mimeType: "image/png", content: PNG };
  const image = await agent.call("run_read", { operation: "files.download", values: {} });
  const large = Buffer.alloc(100 * 1024 + 1, "a");
  current = fileOf(large, "large.txt", "text/plain");
  const linkOnly = await agent.call("run_read", { operation: "files.download", values: {} });

  expect(text.structuredContent).toMatchObject({
    result: { name: "notes.txt", mimeType: "text/plain", sizeBytes: 5, text: "hello" },
    link: { command: expect.any(String) as unknown },
  });
  expect(text.content).toHaveLength(1);
  expect(image.structuredContent).toMatchObject({
    result: { name: "receipt.png", mimeType: "image/png", sizeBytes: PNG.length },
    link: { command: expect.any(String) as unknown },
  });
  expect(image.content?.[1]).toEqual({
    type: "image",
    mimeType: "image/png",
    data: PNG.toString("base64"),
  });
  expect(resultOf(image)).not.toHaveProperty("text");
  expect(linkOnly.structuredContent).toMatchObject({
    result: { name: "large.txt", sizeBytes: large.length },
    link: { command: expect.any(String) as unknown },
  });
  expect(resultOf(linkOnly)).not.toHaveProperty("text");
  expect(linkOnly.content).toHaveLength(1);
});

test("refuses a body one byte over maxBytes with content-length and keeps the link unused", async ({
  orm,
  seed,
}) => {
  const limit = 5 * 1024 * 1024;
  const stored: OperationFile[] = [];
  const agent = await connectedFileAgent(orm, seed, [
    uploadFileOperation(stored, { maxBytes: limit }),
  ]);
  const { ticket } = await askFileLink(agent, "run_write", {
    operation: "files.upload",
    values: {},
    file: { name: "notes.bin" },
  });

  const tooLarge = await agent.useLink(ticket, Buffer.alloc(limit + 1, "a"));
  const [refused] = await agentActivityOf(orm, agent.userId);
  const exact = Buffer.alloc(limit, "b");
  const accepted = await agent.useLink(ticket, exact);

  expect(tooLarge.status).toBe(413);
  expect(await tooLarge.json()).toEqual({
    error: "This file is larger than 5 MB.",
    code: "TOO_LARGE",
  });
  expect(refused).toMatchObject({ tool: "files.upload", outcome: "mistake_in_agent_call" });
  expect(accepted.status).toBe(200);
  expect(stored).toHaveLength(1);
  expect(stored[0]!.bytes.equals(exact)).toBe(true);
});

test("refuses a chunked body one byte over maxBytes and keeps the link unused", async ({
  orm,
  seed,
}) => {
  const limit = 5 * 1024 * 1024;
  const stored: OperationFile[] = [];
  const agent = await connectedFileAgent(orm, seed, [
    uploadFileOperation(stored, { maxBytes: limit }),
  ]);
  const { ticket } = await askFileLink(agent, "run_write", {
    operation: "files.upload",
    values: {},
    file: { name: "notes.bin" },
  });
  const oversized = Buffer.alloc(limit + 1, "a");
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let offset = 0; offset < oversized.length; offset += 65_536) {
        controller.enqueue(oversized.subarray(offset, offset + 65_536));
      }
      controller.close();
    },
  });

  const tooLarge = await postBody(`${agent.url}/api/agent-files`, ticket, body);
  const accepted = await agent.useLink(ticket, Buffer.from("ok"));

  expect(tooLarge.status).toBe(413);
  expect(await tooLarge.json()).toEqual({
    error: "This file is larger than 5 MB.",
    code: "TOO_LARGE",
  });
  expect(accepted.status).toBe(200);
  expect(stored).toEqual([{ name: "notes.bin", bytes: Buffer.from("ok") }]);
});

test("refuses a compressed upload body", async ({ orm, seed }) => {
  const stored: OperationFile[] = [];
  const agent = await connectedFileAgent(orm, seed, [uploadFileOperation(stored)]);
  const { ticket } = await askFileLink(agent, "run_write", {
    operation: "files.upload",
    values: {},
    file: { name: "notes.txt" },
  });

  const response = await agent.useLink(ticket, Buffer.from("hello"), {
    "content-encoding": "gzip",
  });

  expect(response.status).toBe(415);
  expect(await response.json()).toEqual({
    error: "Upload the file without compression.",
    code: "ENCODED",
  });
  expect(stored).toEqual([]);
  const [refused] = await agentActivityOf(orm, agent.userId);
  expect(refused).toMatchObject({ outcome: "mistake_in_agent_call" });
});

test("link uses and text calls share runsPerMinute, then refuse", async ({ orm, seed }) => {
  const stored: OperationFile[] = [];
  const agent = await connectedFileAgent(orm, seed, [
    uploadFileOperation(stored, { name: "docs.upload", runsPerMinute: 2 }),
  ]);
  const call = (file: { name: string; text?: string }) =>
    agent.call("run_write", { operation: "docs.upload", values: {}, file });

  const first = await call({ name: "first.txt", text: "one" });
  const { ticket } = await askFileLink(agent, "run_write", {
    operation: "docs.upload",
    values: {},
    file: { name: "second.txt" },
  });
  const second = await agent.useLink(ticket, Buffer.from("two"));
  const { ticket: thirdTicket } = await askFileLink(agent, "run_write", {
    operation: "docs.upload",
    values: {},
    file: { name: "third.txt" },
  });
  const third = await agent.useLink(thirdTicket, Buffer.from("three"));
  const fourth = await call({ name: "fourth.txt", text: "four" });

  expect(first.isError).toBeUndefined();
  expect(second.status).toBe(200);
  expect(third.status).toBe(429);
  expect(third.headers.get("retry-after")).toBe("60");
  expect(await third.json()).toEqual({
    error: "Too many files. Try again in a minute.",
    code: "RATE_LIMITED",
  });
  expect(fourth).toMatchObject({
    isError: true,
    content: [
      {
        type: "text",
        text: expect.stringContaining("Too many files. Try again in a minute.") as unknown,
      },
    ],
  });
  expect(stored).toHaveLength(2);
});

function fileOf(content: Buffer, name = "report.bin", mimeType = "application/octet-stream") {
  return { name, mimeType, content };
}

function postBody(url: string, ticket: string, body: ReadableStream<Uint8Array>) {
  return fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${ticket}` },
    body,
    duplex: "half",
  });
}

function resultOf(result: { structuredContent?: unknown }): Record<string, unknown> {
  return (result.structuredContent as { result: Record<string, unknown> }).result;
}
