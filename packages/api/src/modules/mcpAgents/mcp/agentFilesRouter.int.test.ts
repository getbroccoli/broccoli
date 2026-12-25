import { eq } from "drizzle-orm";
import { ApplicationError } from "@getbroccoli/sdk";

import {
  agentConnectionService,
  askFileLink,
  connectedFileAgent,
  downloadFileOperation,
  expect,
  SYSTEM,
  test,
  uploadFileOperation,
} from "#test/support";
import type { OperationFile } from "../../../core/files";
import { oauthConsent } from "../../../core/auth";

const REFUSED = { error: "This link has expired or was already used.", code: "LINK_REFUSED" };

test("an upload link runs once with the exact bytes and name", async ({ orm, seed }) => {
  const stored: OperationFile[] = [];
  const agent = await connectedFileAgent(orm, seed, [uploadFileOperation(stored)]);
  const bytes = Buffer.from([0, 1, 2, 255]);

  const { ticket } = await askFileLink(agent, "run_write", {
    operation: "files.upload",
    values: { note: "keep" },
    file: { name: "notes.bin" },
  });
  const used = await agent.useLink(ticket, bytes);
  const retry = await agent.useLink(ticket, bytes);

  expect(used.status).toBe(200);
  expect(await used.json()).toEqual({ result: { name: "notes.bin", sizeBytes: 4 } });
  expect(stored).toEqual([{ name: "notes.bin", bytes }]);
  expect(retry.status).toBe(401);
  expect(await retry.json()).toEqual(REFUSED);
  expect(stored).toHaveLength(1);
});

test("a download link answers the exact bytes once", async ({ orm, seed }) => {
  const bytes = Buffer.from("report bytes");
  const agent = await connectedFileAgent(orm, seed, [
    downloadFileOperation(() => Promise.resolve(fileOf(bytes))),
  ]);
  const { ticket } = await askFileLink(agent, "run_read", {
    operation: "files.download",
    values: {},
  });

  const used = await agent.useLink(ticket);
  const retry = await agent.useLink(ticket);

  expect(used.status).toBe(200);
  expect(Buffer.from(await used.arrayBuffer())).toEqual(bytes);
  expect(retry.status).toBe(401);
  expect(await retry.json()).toEqual(REFUSED);
});

test("a missing, altered or expired ticket answers the same refusal", async ({ orm, seed }) => {
  let now = new Date("2026-01-15T10:00:00Z");
  const agent = await connectedFileAgent(orm, seed, [uploadFileOperation([])], {
    clock: () => now,
  });
  const alteredTicket = alter(
    (
      await askFileLink(agent, "run_write", {
        operation: "files.upload",
        values: {},
        file: { name: "notes.txt" },
      })
    ).ticket,
  );
  const expiredTicket = (
    await askFileLink(agent, "run_write", {
      operation: "files.upload",
      values: {},
      file: { name: "notes.txt" },
    })
  ).ticket;

  const missing = await fetch(`${agent.url}/api/agent-files`, { method: "POST" });
  const altered = await agent.useLink(alteredTicket, Buffer.from("x"));
  now = new Date("2026-01-15T10:10:00Z");
  const expired = await agent.useLink(expiredTicket, Buffer.from("x"));

  for (const response of [missing, altered, expired]) {
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual(REFUSED);
  }
});

test("a link that expires while the body is sent is refused and stores nothing", async ({
  orm,
  seed,
}) => {
  const stored: OperationFile[] = [];
  let now = new Date("2026-01-15T10:00:00Z");
  let whileSending = () => {};
  const operation = uploadFileOperation(stored, {
    authorize: () => Promise.resolve(whileSending()),
  });
  const agent = await connectedFileAgent(orm, seed, [operation], { clock: () => now });
  const { ticket } = await askFileLink(agent, "run_write", {
    operation: "files.upload",
    values: {},
    file: { name: "notes.txt" },
  });
  whileSending = () => {
    now = new Date("2026-01-15T10:10:00Z");
  };

  const response = await agent.useLink(ticket, Buffer.from("x"));

  expect(response.status).toBe(401);
  expect(await response.json()).toEqual(REFUSED);
  expect(stored).toEqual([]);
});

test("a link whose connection ended before use is refused and stores nothing", async ({
  orm,
  seed,
}) => {
  const stored: OperationFile[] = [];
  const agent = await connectedFileAgent(orm, seed, [uploadFileOperation(stored)]);
  const { ticket } = await askFileLink(agent, "run_write", {
    operation: "files.upload",
    values: {},
    file: { name: "notes.txt" },
  });
  await agentConnectionService(orm).endConnections(SYSTEM, {
    userId: agent.userId,
    reason: "disconnected_by_person",
  });

  const response = await agent.useLink(ticket, Buffer.from("x"));

  expect(response.status).toBe(401);
  expect(await response.json()).toEqual(REFUSED);
  expect(stored).toEqual([]);
});

test("a link whose connection ends while the body is sent is refused and stores nothing", async ({
  orm,
  seed,
}) => {
  const stored: OperationFile[] = [];
  const authorized = deferred();
  let usingLink = false;
  const operation = uploadFileOperation(stored, {
    authorize: () => {
      if (usingLink) authorized.resolve();
      return Promise.resolve();
    },
  });
  const agent = await connectedFileAgent(orm, seed, [operation]);
  const { ticket } = await askFileLink(agent, "run_write", {
    operation: "files.upload",
    values: {},
    file: { name: "notes.txt" },
  });
  usingLink = true;
  let streamController!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array([1]));
      streamController = controller;
    },
  });

  const pending = fetch(`${agent.url}/api/agent-files`, {
    method: "POST",
    headers: { authorization: `Bearer ${ticket}` },
    body,
    duplex: "half",
  });
  await authorized.promise;
  await agentConnectionService(orm).endConnections(SYSTEM, {
    userId: agent.userId,
    reason: "disconnected_by_person",
  });
  streamController.enqueue(new Uint8Array([2]));
  streamController.close();
  const response = await pending;

  expect(response.status).toBe(401);
  expect(await response.json()).toEqual(REFUSED);
  expect(stored).toEqual([]);
});

test("a write scope removed after the link was made refuses the upload", async ({ orm, seed }) => {
  const stored: OperationFile[] = [];
  const agent = await connectedFileAgent(orm, seed, [uploadFileOperation(stored)]);
  const { ticket } = await askFileLink(agent, "run_write", {
    operation: "files.upload",
    values: {},
    file: { name: "notes.txt" },
  });
  await orm
    .update(oauthConsent)
    .set({ scopes: ["broccoli:read"] })
    .where(eq(oauthConsent.id, agent.connectionId));

  const response = await agent.useLink(ticket, Buffer.from("x"));

  expect(response.status).toBe(401);
  expect(await response.json()).toEqual(REFUSED);
  expect(stored).toEqual([]);
});

test("two parallel uses of one link store one file", async ({ orm, seed }) => {
  const stored: OperationFile[] = [];
  const agent = await connectedFileAgent(orm, seed, [uploadFileOperation(stored)]);
  const { ticket } = await askFileLink(agent, "run_write", {
    operation: "files.upload",
    values: {},
    file: { name: "notes.txt" },
  });
  const bytes = Buffer.from("same bytes");

  const responses = await Promise.all([agent.useLink(ticket, bytes), agent.useLink(ticket, bytes)]);
  const refused = responses.find(({ status }) => status === 401);

  expect(responses.map(({ status }) => status).sort()).toEqual([200, 401]);
  expect(await refused!.json()).toEqual(REFUSED);
  expect(stored).toEqual([{ name: "notes.txt", bytes }]);
});

test("an operation's own error answers its status, sentence and code and uses the link up", async ({
  orm,
  seed,
}) => {
  const failing = uploadFileOperation([], {
    name: "files.missing",
    run: () => Promise.reject(new ApplicationError("NOT_FOUND", "The record is gone.")),
  });
  const agent = await connectedFileAgent(orm, seed, [failing]);
  const { ticket } = await askFileLink(agent, "run_write", {
    operation: "files.missing",
    values: {},
    file: { name: "notes.txt" },
  });

  const used = await agent.useLink(ticket, Buffer.from("x"));
  const retry = await agent.useLink(ticket, Buffer.from("x"));

  expect(used.status).toBe(404);
  expect(await used.json()).toEqual({ error: "The record is gone.", code: "NOT_FOUND" });
  expect(retry.status).toBe(401);
  expect(await retry.json()).toEqual(REFUSED);
});

test("an unexpected error answers 500 with the retry sentence and uses the link up", async ({
  orm,
  seed,
}) => {
  const broken = uploadFileOperation([], {
    name: "files.broken",
    run: () => Promise.reject(new Error("database password secret")),
  });
  const agent = await connectedFileAgent(orm, seed, [broken]);
  const { ticket } = await askFileLink(agent, "run_write", {
    operation: "files.broken",
    values: {},
    file: { name: "notes.txt" },
  });

  const used = await agent.useLink(ticket, Buffer.from("x"));
  const retry = await agent.useLink(ticket, Buffer.from("x"));

  expect(used.status).toBe(500);
  expect(await used.json()).toEqual({
    error: "Broccoli could not finish this. Read the record before trying again.",
    code: "FAILED",
  });
  expect(retry.status).toBe(401);
  expect(await retry.json()).toEqual(REFUSED);
});

function fileOf(content: Buffer, name = "report.bin", mimeType = "application/octet-stream") {
  return { name, mimeType, content };
}

function alter(ticket: string): string {
  const [payload, signature] = ticket.split(".") as [string, string];
  const first = signature[0] === "a" ? "b" : "a";
  return `${payload}.${first}${signature.slice(1)}`;
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
