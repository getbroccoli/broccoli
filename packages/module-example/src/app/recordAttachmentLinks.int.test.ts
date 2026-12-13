import { sql, type Orm } from "@getbroccoli/sdk/db";

import {
  agentConnectionService,
  agentTokenService,
  attachmentItems,
  expect,
  ITEM_TYPE,
  lockWait,
  PDF,
  recordAttachmentService,
  recordHistory,
  recordsHandle,
  signedIn,
  storedFileIds,
  SYSTEM,
  test,
  type TestSeed,
} from "#test/support";
import { exampleItems } from "../db";

const REFUSED = {
  code: "LINK_REFUSED",
  message: "This upload link has expired or was already used.",
};

test("a write connection gets a ten-minute upload link for the selected item and name", async ({
  orm,
  seed,
}) => {
  const issuedAt = new Date();
  issuedAt.setUTCMilliseconds(0);
  const { service, agent, input, connection } = await attachmentAgent(orm, seed, {
    clock: () => issuedAt,
  });

  const link = await service.attachmentUploadLink(agent, input);

  expect(link.uploadUrl).toBe("https://example.com/api/record-attachments/by-link");
  expect(link.expiresAt).toBe(new Date(issuedAt.getTime() + 600_000).toISOString());
  const ticket = await service.readUploadTicket(ticketOf(link.command));
  expect(ticket).toMatchObject({
    userId: agent.user!.userId,
    ...connection,
    recordType: ITEM_TYPE,
    recordId: input.recordId,
    fileName: "plan.pdf",
  });
});

test("only a connected agent can ask for an upload link", async ({ orm, seed }) => {
  const { coordinator, service, input } = await attachmentAgent(orm, seed);

  await expect(service.attachmentUploadLink(coordinator, input)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

test("a read-only agent connection cannot get an upload link", async ({ orm, seed }) => {
  const { agent, service, input } = await attachmentAgent(orm, seed, { scopes: ["broccoli:read"] });

  await expect(service.attachmentUploadLink(agent, input)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Allow your agent to change things in Broccoli first.",
  });
});

test("a write connection cannot get a link when its person may only read the item", async ({
  orm,
  seed,
}) => {
  const { agent, service, input } = await attachmentAgent(orm, seed, { assignee: true });

  await expect(service.attachmentUploadLink(agent, input)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot change attachments on this record.",
  });
});

test("a write connection gets the missing record refusal for an unreadable item", async ({
  orm,
  seed,
}) => {
  const { agent, service, input, otherItem } = await attachmentAgent(orm, seed, { assignee: true });

  await expect(
    service.attachmentUploadLink(agent, { ...input, recordId: otherItem }),
  ).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "Record not found.",
  });
});

test("a type that stops offering attachments refuses new and outstanding links", async ({
  orm,
  seed,
}) => {
  const { agent, registry, service, input } = await attachmentAgent(orm, seed);
  const { command } = await service.attachmentUploadLink(agent, input);
  const ticket = (await service.readUploadTicket(ticketOf(command)))!;
  const disabled = recordAttachmentService(orm, {
    ...registry,
    [ITEM_TYPE]: { ...registry[ITEM_TYPE], attachments: false },
  });

  await expect(disabled.attachmentUploadLink(agent, input)).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  await expect(disabled.addByLink(agent, { ticket, bytes: PDF })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  expect(await storedFileIds(orm)).toEqual([]);
});

test("a link refuses an unsupported file name at issue", async ({ orm, seed }) => {
  const { agent, service, input } = await attachmentAgent(orm, seed);

  await expect(
    service.attachmentUploadLink(agent, { ...input, fileName: "plan.svg" }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "file", code: "unsupported_file" }],
  });
});

test("using a link adds only to its item and records the agent as author", async ({
  orm,
  seed,
}) => {
  const { agent, service, input, otherItem, coordinator } = await attachmentAgent(orm, seed);
  const { command } = await service.attachmentUploadLink(agent, input);
  const ticket = (await service.readUploadTicket(ticketOf(command)))!;

  const added = await service.addByLink(agent, { ticket, bytes: PDF });

  expect(added.name).toBe(input.fileName);
  const { edges } = await service.list(coordinator, ITEM_TYPE, input.recordId, {});
  expect(edges.map(({ node }) => node.id)).toEqual([added.id]);
  expect((await service.list(coordinator, ITEM_TYPE, otherItem, {})).edges).toEqual([]);
  const history = await recordHistory.read(orm, ITEM_TYPE, input.recordId, {});
  expect(history.edges.map(({ node }) => node.author)).toEqual([
    { kind: "CONNECTED_AGENT", id: agent.user!.userId },
  ]);
});

test("deleting an item leaves no attachment bytes or upload history from an in-flight link", async ({
  orm,
  seed,
  transact,
}) => {
  const { agent, registry, input } = await attachmentAgent(orm, seed);
  registry[ITEM_TYPE].port!.storage = {
    table: exampleItems,
    id: exampleItems.id,
    columns: { reference: exampleItems.reference },
  };
  const records = recordsHandle(orm, registry);
  const service = recordAttachmentService(orm, registry);
  const { command } = await service.attachmentUploadLink(agent, input);
  const ticket = (await service.readUploadTicket(ticketOf(command)))!;
  const wait = lockWait(orm);

  const [deletion, upload] = await wait.during(
    wait.beforeCommit(transact)((tx) => records.delete(SYSTEM, tx, input)),
    () => service.addByLink(agent, { ticket, bytes: PDF }),
  );

  if (deletion.status === "rejected") throw deletion.reason;
  expect(upload).toMatchObject({ status: "rejected", reason: { code: "NOT_FOUND" } });
  expect(await storedFileIds(orm)).toEqual([]);
  const history = await recordHistory.read(orm, ITEM_TYPE, input.recordId, {});
  expect(history.edges.map(({ node }) => node.operation)).toEqual(["DELETED"]);
});

test("a used link is refused before the body and again at commit", async ({ orm, seed }) => {
  const { agent, service, input } = await attachmentAgent(orm, seed);
  const { command } = await service.attachmentUploadLink(agent, input);
  const raw = ticketOf(command);
  const ticket = (await service.readUploadTicket(raw))!;
  await service.addByLink(agent, { ticket, bytes: PDF });

  expect(await service.readUploadTicket(raw)).toBeNull();
  await expect(service.addByLink(agent, { ticket, bytes: PDF })).rejects.toMatchObject(REFUSED);
  expect(await storedFileIds(orm)).toHaveLength(1);
  expect((await orm.execute(sql`select jti from managed_ticket`)).rows).toEqual([
    { jti: ticket.jti },
  ]);
});

test("ending a connection after the ticket is read refuses the upload", async ({ orm, seed }) => {
  const { agent, service, input } = await attachmentAgent(orm, seed);
  const { command } = await service.attachmentUploadLink(agent, input);
  const ticket = (await service.readUploadTicket(ticketOf(command)))!;
  await agentConnectionService(orm).endConnections(SYSTEM, {
    userId: agent.user!.userId,
    reason: "disconnected_by_person",
  });

  await expect(service.addByLink(agent, { ticket, bytes: PDF })).rejects.toMatchObject(REFUSED);
  expect(await storedFileIds(orm)).toEqual([]);
});

test("another connection of the same person cannot use the ticket", async ({ orm, seed }) => {
  const { agent, service, input, coordinatorGrants } = await attachmentAgent(orm, seed);
  const { command } = await service.attachmentUploadLink(agent, input);
  const ticket = (await service.readUploadTicket(ticketOf(command)))!;
  const second = await seed.agentConnection({
    userId: agent.user!.userId,
    scopes: ["broccoli:write"],
  });
  const other = signedIn(orm, {
    employeeId: agent.user!.employeeId,
    grants: coordinatorGrants,
    agentConnection: { id: second.connectionId, scopes: ["broccoli:write"] },
  });

  await expect(service.addByLink(other, { ticket, bytes: PDF })).rejects.toMatchObject(REFUSED);
  expect(await service.readUploadTicket(ticketOf(command))).toMatchObject({ jti: ticket.jti });
  expect(await storedFileIds(orm)).toEqual([]);
});

test("losing the update right after issue refuses the upload and keeps its ticket unused", async ({
  orm,
  seed,
}) => {
  const { agent, service, input, employeeGrants, connection } = await attachmentAgent(orm, seed);
  const { command } = await service.attachmentUploadLink(agent, input);
  const token = ticketOf(command);
  const ticket = (await service.readUploadTicket(token))!;
  const reader = signedIn(orm, {
    employeeId: agent.user!.employeeId,
    grants: employeeGrants,
    agentConnection: { id: connection.connectionId, scopes: ["broccoli:write"] },
  });

  await expect(service.addByLink(reader, { ticket, bytes: PDF })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  expect(await service.readUploadTicket(token)).toMatchObject({ jti: ticket.jti });
  expect(await storedFileIds(orm)).toEqual([]);
});

test("a ticket expiring during upload is refused on read and at commit", async ({ orm, seed }) => {
  let now = new Date();
  const { agent, service, input } = await attachmentAgent(orm, seed, { clock: () => now });
  const { command, expiresAt } = await service.attachmentUploadLink(agent, input);
  const token = ticketOf(command);
  const ticket = (await service.readUploadTicket(token))!;
  now = new Date(expiresAt);

  expect(await service.readUploadTicket(token)).toBeNull();
  await expect(service.addByLink(agent, { ticket, bytes: PDF })).rejects.toMatchObject(REFUSED);
  expect(await storedFileIds(orm)).toEqual([]);
});

test("a token call gets an upload link and uploads", async ({ orm, seed }) => {
  const { service, input, tokenAgent } = await attachmentTokenAgent(orm, seed);
  const { command } = await service.attachmentUploadLink(tokenAgent, input);
  const ticket = (await service.readUploadTicket(ticketOf(command)))!;

  const added = await service.addByLink(tokenAgent, { ticket, bytes: PDF });

  expect(added.name).toBe(input.fileName);
  expect(await storedFileIds(orm)).toHaveLength(1);
});

test("revoking the token after the ticket is read refuses the upload", async ({ orm, seed }) => {
  const { service, input, tokenAgent, coordinator, token } = await attachmentTokenAgent(orm, seed);
  const { command } = await service.attachmentUploadLink(tokenAgent, input);
  const ticket = (await service.readUploadTicket(ticketOf(command)))!;
  await agentTokenService(orm).revokeToken(coordinator, { id: token.id });

  await expect(service.addByLink(tokenAgent, { ticket, bytes: PDF })).rejects.toMatchObject(
    REFUSED,
  );
  expect(await storedFileIds(orm)).toEqual([]);
});

async function attachmentAgent(
  orm: Orm,
  seed: TestSeed,
  {
    assignee = false,
    scopes = ["broccoli:write"],
    clock = () => new Date(),
  }: { assignee?: boolean; scopes?: string[]; clock?: () => Date } = {},
) {
  const items = await attachmentItems(orm, seed);
  const person = assignee ? items.sam : items.coordinator;
  const connection = await seed.agentConnection({
    userId: person.user!.userId,
    scopes,
    connectedAt: clock(),
  });
  const agent = signedIn(orm, {
    employeeId: person.user!.employeeId,
    grants: assignee ? items.employeeGrants : items.coordinatorGrants,
    agentConnection: { id: connection.connectionId, scopes },
  });
  return {
    ...items,
    connection,
    agent,
    service: recordAttachmentService(orm, items.registry, clock),
    input: {
      recordType: ITEM_TYPE,
      recordId: items.item,
      fileName: "plan.pdf",
      origin: "https://example.com",
    } as const,
  };
}

/** The coordinator's agent, calling with a read-and-write token instead of a connection. */
async function attachmentTokenAgent(orm: Orm, seed: TestSeed) {
  const items = await attachmentAgent(orm, seed);
  const token = await seed.agentToken({ userId: items.coordinator.user!.userId });
  const tokenAgent = signedIn(orm, {
    employeeId: items.coordinator.user!.employeeId,
    grants: items.coordinatorGrants,
    agentConnection: { id: token.id, scopes: ["broccoli:read", "broccoli:write"] },
  });
  return { ...items, token, tokenAgent };
}

function ticketOf(command: string) {
  const ticket = /\\n' '([^']+)' \| curl/.exec(command)?.[1];
  if (!ticket) throw new Error("Missing upload ticket in command");
  return ticket;
}
