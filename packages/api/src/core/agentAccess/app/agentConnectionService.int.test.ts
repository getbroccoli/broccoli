import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, vi } from "vitest";

import {
  actingAs,
  ADMIN,
  agentConnectionService,
  domainEvents,
  expect,
  OWNER,
  SYSTEM,
  test,
} from "#test/support";
import { oauthConsent } from "../../auth";

test("refuses disconnecting the agent while acting as another employee", async ({ orm, seed }) => {
  const employee = await seed.employee();
  await seed.agentConnection({ userId: ADMIN.user!.userId });
  const acting = actingAs(orm, { actor: ADMIN, employeeId: employee.id });

  await expect(agentConnectionService(orm).disconnectMyAgent(acting)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
});

test("disconnect publishes one connection change for the caller", async ({ orm, seed }) => {
  const userId = OWNER.user!.userId;
  await seed.agentConnection({ userId });
  await seed.agentConnection({ userId });
  const { transact, events } = domainEvents(orm);

  await agentConnectionService(orm, { transact }).disconnectMyAgent(OWNER);

  expect(events).toEqual([{ type: "agentAccess.connection_changed", payload: { userId } }]);
});

test("disconnect without a connection publishes nothing", async ({ orm }) => {
  const { transact, events } = domainEvents(orm);

  await agentConnectionService(orm, { transact }).disconnectMyAgent(OWNER);

  expect(events).toEqual([]);
});

test("allowing an agent publishes a connection change for that person", async ({ orm, seed }) => {
  const userId = OWNER.user!.userId;
  const { clientId } = await seed.agentConnection({ userId });
  const { transact, events } = domainEvents(orm);

  await agentConnectionService(orm, { transact }).keepOnlyConnection(SYSTEM, { userId, clientId });

  expect(events).toEqual([{ type: "agentAccess.connection_changed", payload: { userId } }]);
});

test("a password reset publishes one connection change for that person", async ({ orm, seed }) => {
  const userId = OWNER.user!.userId;
  await seed.agentConnection({ userId });
  await seed.agentConnection({ userId });
  const { transact, events } = domainEvents(orm);

  await agentConnectionService(orm, { transact }).endConnections(SYSTEM, {
    userId,
    reason: "ended_by_password_reset",
  });

  expect(events).toEqual([{ type: "agentAccess.connection_changed", payload: { userId } }]);
});

test("using a connection unused for 31 days publishes a connection change", async ({
  orm,
  seed,
}) => {
  const userId = OWNER.user!.userId;
  const { clientId } = await seed.agentConnection({
    userId,
    connectedAt: new Date("2026-10-12T12:00:00Z"),
  });
  const { transact, events } = domainEvents(orm);

  await agentConnectionService(orm, { transact }).useAgentConnection(SYSTEM, { userId, clientId });

  expect(events).toEqual([{ type: "agentAccess.connection_changed", payload: { userId } }]);
});

test("disconnect ends the caller's connection and refuses its next use", async ({ orm, seed }) => {
  const connectedAt = new Date("2026-11-11T12:00:00Z");
  const { clientId, connectionId } = await seed.agentConnection({
    userId: OWNER.user!.userId,
    clientName: "Claude Code",
    connectedAt,
  });
  const service = agentConnectionService(orm);

  const ended = await service.disconnectMyAgent(OWNER);

  expect(ended).toEqual({
    id: connectionId,
    clientId,
    clientName: "Claude Code",
    connectedAt,
    endedAt: new Date("2026-11-12T12:00:00Z"),
    reason: "disconnected_by_person",
  });
  expect(await service.readMyAgentConnection(OWNER)).toBeNull();
  expect(
    await service.useAgentConnection(SYSTEM, { userId: OWNER.user!.userId, clientId }),
  ).toBeNull();
});

test("disconnect and the last ending name the same connection when several end at once", async ({
  orm,
  seed,
}) => {
  await seed.agentConnection({
    userId: OWNER.user!.userId,
    connectedAt: new Date("2026-11-10T12:00:00Z"),
  });
  const { connectionId } = await seed.agentConnection({
    userId: OWNER.user!.userId,
    connectedAt: new Date("2026-11-11T12:00:00Z"),
  });
  const service = agentConnectionService(orm);

  const ended = await service.disconnectMyAgent(OWNER);

  expect(ended).toMatchObject({ id: connectionId });
  expect(await service.readMyLastEndedConnection(OWNER)).toMatchObject({ id: connectionId });
});

test("disconnect and the last ending name the same connection when several connected at the same moment", async ({
  orm,
  seed,
}) => {
  const connectedAt = new Date("2026-11-11T12:00:00Z");
  await seed.agentConnection({ userId: OWNER.user!.userId, connectedAt });
  await seed.agentConnection({ userId: OWNER.user!.userId, connectedAt });
  const service = agentConnectionService(orm);

  const ended = await service.disconnectMyAgent(OWNER);

  expect(ended).not.toBeNull();
  expect(await service.readMyLastEndedConnection(OWNER)).toMatchObject({ id: ended!.id });
});

test("disconnect without a connection returns null", async ({ orm }) => {
  const ended = await agentConnectionService(orm).disconnectMyAgent(OWNER);

  expect(ended).toBeNull();
});

test("disconnect leaves another person's connection connected", async ({ orm, seed }) => {
  await seed.agentConnection({ userId: OWNER.user!.userId });
  const { connectionId } = await seed.agentConnection({ userId: ADMIN.user!.userId });
  const service = agentConnectionService(orm);

  await service.disconnectMyAgent(OWNER);

  expect(await service.readMyAgentConnection(ADMIN)).toMatchObject({ id: connectionId });
});

test("disconnect refuses a caller without a user", async ({ orm }) => {
  await expect(agentConnectionService(orm).disconnectMyAgent(SYSTEM)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

test("a password reset records why the connection ended and its client name", async ({
  orm,
  seed,
}) => {
  const { connectionId } = await seed.agentConnection({
    userId: OWNER.user!.userId,
    clientName: "Claude Code",
  });
  const service = agentConnectionService(orm);

  await service.endConnections(SYSTEM, {
    userId: OWNER.user!.userId,
    reason: "ended_by_password_reset",
  });

  expect(await service.readMyLastEndedConnection(OWNER)).toMatchObject({
    id: connectionId,
    clientName: "Claude Code",
    reason: "ended_by_password_reset",
  });
});

test("allowing another agent records the first connection as replaced", async ({ orm, seed }) => {
  const first = await seed.agentConnection({ userId: OWNER.user!.userId });
  const second = await seed.agentConnection({ userId: OWNER.user!.userId });
  const service = agentConnectionService(orm);

  await service.keepOnlyConnection(SYSTEM, {
    userId: OWNER.user!.userId,
    clientId: second.clientId,
  });

  expect(await service.readMyLastEndedConnection(OWNER)).toMatchObject({
    id: first.connectionId,
    reason: "replaced_by_another_agent",
  });
});

test("the last ending is the most recent of several", async ({ orm, seed }) => {
  await seed.agentConnection({ userId: OWNER.user!.userId });
  const service = agentConnectionService(orm);
  await service.disconnectMyAgent(OWNER);
  vi.setSystemTime(new Date("2026-11-13T12:00:00Z"));
  const { connectionId } = await seed.agentConnection({ userId: OWNER.user!.userId });
  await service.endConnections(SYSTEM, {
    userId: OWNER.user!.userId,
    reason: "ended_by_password_reset",
  });

  const ended = await service.readMyLastEndedConnection(OWNER);

  expect(ended).toMatchObject({
    id: connectionId,
    endedAt: new Date("2026-11-13T12:00:00Z"),
    reason: "ended_by_password_reset",
  });
});

test("a person reads only their own ending", async ({ orm, seed }) => {
  const { connectionId } = await seed.agentConnection({ userId: ADMIN.user!.userId });
  const service = agentConnectionService(orm);
  await service.disconnectMyAgent(ADMIN);

  expect(await service.readMyLastEndedConnection(OWNER)).toBeNull();
  expect(await service.readMyLastEndedConnection(ADMIN)).toMatchObject({ id: connectionId });
});

test("using a connection unused for 31 days records why it ended", async ({ orm, seed }) => {
  const { clientId, connectionId } = await seed.agentConnection({
    userId: OWNER.user!.userId,
    connectedAt: new Date("2026-10-12T12:00:00Z"),
  });
  const service = agentConnectionService(orm);

  const connected = await service.useAgentConnection(SYSTEM, {
    userId: OWNER.user!.userId,
    clientId,
  });

  expect(connected).toBeNull();
  expect(await service.readMyLastEndedConnection(OWNER)).toMatchObject({
    id: connectionId,
    reason: "ended_after_30_days_unused",
  });
});

test("using a connection returns only scopes allowed by every consent for that client", async ({
  orm,
  seed,
}) => {
  const userId = OWNER.user!.userId;
  const { clientId, connectionId } = await seed.agentConnection({ userId });
  await orm
    .update(oauthConsent)
    .set({ scopes: ["broccoli:read", "broccoli:write", "offline_access"] })
    .where(eq(oauthConsent.id, connectionId));
  const earlier = new Date("2026-11-11T12:00:00Z");
  await orm.insert(oauthConsent).values({
    id: randomUUID(),
    userId,
    clientId,
    scopes: ["broccoli:read", "offline_access"],
    createdAt: earlier,
    updatedAt: earlier,
  });

  const connection = await agentConnectionService(orm).useAgentConnection(SYSTEM, {
    userId,
    clientId,
  });

  expect(connection?.scopes).toContain("broccoli:read");
  expect(connection?.scopes).not.toContain("broccoli:write");
});

test("the current connection includes when the agent last used it", async ({ orm, seed }) => {
  const { clientId } = await seed.agentConnection({
    userId: OWNER.user!.userId,
    connectedAt: new Date("2026-11-11T12:00:00Z"),
  });
  const service = agentConnectionService(orm);
  await service.useAgentConnection(SYSTEM, { userId: OWNER.user!.userId, clientId });

  const connection = await service.readMyAgentConnection(OWNER);

  expect(connection?.lastUsedAt).toEqual(new Date("2026-11-12T12:00:00Z"));
});

const ticks: string[] = [];
const realAdvance = vi.advanceTimersByTime.bind(vi);
vi.advanceTimersByTime = (ms: number) => {
  ticks.push(`advanceTimersByTime(${ms}) ${new Error().stack}`);
  return realAdvance(ms);
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-12T12:00:00Z"));
  const clock = (Date as unknown as { clock: { now: number } }).clock;
  let now = clock.now;
  Object.defineProperty(clock, "now", {
    configurable: true,
    get: () => now,
    set: (next: number) => {
      ticks.push(`clock.now ${now} -> ${next} ${new Error().stack}`);
      now = next;
    },
  });
});
afterEach(({ task }) => {
  const seen = ticks.filter((t) => !t.includes("2026-11-13") && !t.startsWith("clock.now 1794484800000 -> 1794571200000"));
  ticks.length = 0;
  if (seen.length) throw new Error(`DIAG ${task.name}\n${seen.join("\n")}`);
});

afterEach(() => vi.useRealTimers());
