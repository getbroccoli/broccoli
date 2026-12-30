import { eq, sql } from "drizzle-orm";
import { ormOf } from "@getbroccoli/sdk/db";
import { afterEach, beforeEach, vi } from "vitest";

import {
  actingAs,
  ADMIN,
  agentConnectionService,
  agentTokenService,
  domainEvents,
  expect,
  OWNER,
  signedIn,
  SYSTEM,
  test,
  testTransactor,
} from "#test/support";
import { user } from "../../auth";
import { agentTokens } from "../db";
import { AGENT_TOKEN_CLIENT_ID, hashAgentTokenSecret, scopesIn } from "../domain";

const FACTORY = {
  name: "Factory",
  areas: [{ id: "acme.example", access: "READ_AND_WRITE" as const }],
};

const PUBLISH_TOKEN = {
  ...FACTORY,
  areas: [{ id: "sandboxes", access: "READ_AND_WRITE" as const }],
  permissions: ["PUBLISH"] as const,
};

test("refuses a non-owner's publish permission before its areas, storing nothing", async ({
  orm,
  seed,
}) => {
  await seed.user({ id: ADMIN.user!.userId, email: "admin@example.com" });
  const input = { ...PUBLISH_TOKEN, areas: FACTORY.areas };

  await expect(agentTokenService(orm).createToken(ADMIN, input)).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "permissions", code: "not_allowed" }],
  });
  expect(await orm.select().from(agentTokens)).toEqual([]);
});

test("uses the owner's token with the publish permission", async ({ orm, seed }) => {
  const owner = await seed.owner();
  const service = agentTokenService(orm);
  const { secret } = await service.createToken(owner, PUBLISH_TOKEN);

  const used = await service.useToken(SYSTEM, { secret });
  const listed = await service.listMyTokens(owner, {});

  expect(used).toMatchObject({ userId: owner.user!.userId, writeModules: ["sandboxes"] });
  expect(scopesIn("sandboxes", used!)).toContain("broccoli:publish");
  expect(listed.edges.map(({ node }) => node.permissions)).toEqual([["PUBLISH"]]);
});

test("create returns the secret once and stores only its hash", async ({ orm, seed }) => {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });

  const { token, secret } = await agentTokenService(orm).createToken(OWNER, FACTORY);

  const [row] = await orm.select().from(agentTokens).where(eq(agentTokens.id, token.id));
  expect(row?.secretHash).toBe(hashAgentTokenSecret(secret));
  expect(JSON.stringify(row)).not.toContain(secret.slice("broccoli_agent_".length));
});

test("a new token lives 90 days unless another lifetime is picked", async ({ orm, seed }) => {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });

  const { token } = await agentTokenService(orm).createToken(OWNER, FACTORY);

  expect(token).toEqual({
    id: expect.any(String) as unknown,
    name: "Factory",
    modules: ["acme.example"],
    writeModules: ["acme.example"],
    permissions: [],
    createdAt: new Date("2026-12-08T10:00:00Z"),
    expiresAt: new Date("2027-03-08T10:00:00Z"),
    lastUsedAt: null,
  });
});

test("refuses an area the server does not offer", async ({ orm, seed }) => {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });

  await expect(
    agentTokenService(orm).createToken(OWNER, {
      ...FACTORY,
      areas: [{ id: "payroll", access: "READ_ONLY" }],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "areas", code: "invalid" }],
  });
});

test("the list shows live and expired tokens newest first, never revoked ones", async ({
  orm,
  seed,
}) => {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });
  const service = agentTokenService(orm);
  vi.setSystemTime(new Date("2026-10-01T10:00:00Z"));
  await service.createToken(OWNER, { ...FACTORY, name: "Expired", expiresInDays: 30 });
  vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
  await service.createToken(OWNER, { ...FACTORY, name: "Live" });
  const { token: revoked } = await service.createToken(OWNER, { ...FACTORY, name: "Revoked" });
  await service.revokeToken(OWNER, { id: revoked.id });

  const tokens = await service.listMyTokens(OWNER, {});

  expect(tokens.edges.map(({ node }) => node.name)).toEqual(["Live", "Expired"]);
});

test("the list is paged", async ({ orm, seed }) => {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });
  const service = agentTokenService(orm);
  for (const name of ["First", "Second", "Third"]) {
    vi.setSystemTime(new Date(Date.now() + 1000));
    await service.createToken(OWNER, { ...FACTORY, name });
  }

  const first = await service.listMyTokens(OWNER, { first: 2 });
  const next = await service.listMyTokens(OWNER, { first: 2, after: first.pageInfo.endCursor });

  expect(first.edges.map(({ node }) => node.name)).toEqual(["Third", "Second"]);
  expect(first.pageInfo.hasNextPage).toBe(true);
  expect(next.edges.map(({ node }) => node.name)).toEqual(["First"]);
  expect(next.pageInfo.hasNextPage).toBe(false);
});

test("a person lists only their own tokens", async ({ orm, seed }) => {
  await seed.agentToken({ userId: ADMIN.user!.userId });

  const tokens = await agentTokenService(orm).listMyTokens(OWNER, {});

  expect(tokens.edges).toEqual([]);
});

test("revoking another person's token reads as not found and the token keeps working", async ({
  orm,
  seed,
}) => {
  const { id, secret } = await seed.agentToken({ userId: ADMIN.user!.userId });
  const service = agentTokenService(orm);

  await expect(service.revokeToken(OWNER, { id })).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "Agent token not found.",
  });
  expect(await service.useToken(SYSTEM, { secret })).not.toBeNull();
});

test("a revoked token stops at once", async ({ orm, seed }) => {
  const { id, secret } = await seed.agentToken({ userId: OWNER.user!.userId });
  const service = agentTokenService(orm);

  await service.revokeToken(OWNER, { id });

  expect(await service.useToken(SYSTEM, { secret })).toBeNull();
});

test("revoking a revoked token reads as not found", async ({ orm, seed }) => {
  const { id } = await seed.agentToken({ userId: OWNER.user!.userId, revokedAt: new Date() });

  await expect(agentTokenService(orm).revokeToken(OWNER, { id })).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "Agent token not found.",
  });
});

test("refuses a second live token with the same name in any case", async ({ orm, seed }) => {
  await seed.agentToken({ userId: OWNER.user!.userId, name: "Factory" });

  await expect(
    agentTokenService(orm).createToken(OWNER, { ...FACTORY, name: "FACTORY" }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "name", code: "taken" }],
  });
});

test("a revoked token's name can be used again", async ({ orm, seed }) => {
  await seed.agentToken({ userId: OWNER.user!.userId, name: "Factory", revokedAt: new Date() });

  const { token } = await agentTokenService(orm).createToken(OWNER, FACTORY);

  expect(token.name).toBe("Factory");
});

test("refuses creating a token while acting as another employee", async ({ orm, seed }) => {
  const employee = await seed.employee();
  const acting = actingAs(orm, { actor: ADMIN, employeeId: employee.id });

  await expect(agentTokenService(orm).createToken(acting, FACTORY)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
});

test("refuses revoking a token while acting as another employee", async ({ orm, seed }) => {
  const employee = await seed.employee();
  const acting = actingAs(orm, { actor: ADMIN, employeeId: employee.id });
  const { id } = await seed.agentToken({ userId: acting.user!.userId });

  await expect(agentTokenService(orm).revokeToken(acting, { id })).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
});

test("refuses an agent creating a token", async ({ orm }) => {
  const agent = signedIn(orm, {
    employeeId: null,
    profiles: ["OWNER"],
    agentConnection: { id: "connection", scopes: ["broccoli:read", "broccoli:write"] },
  });

  await expect(agentTokenService(orm).createToken(agent, FACTORY)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "An agent cannot manage agent tokens.",
  });
});

test("refuses an agent revoking a token", async ({ orm, seed }) => {
  const agent = signedIn(orm, {
    employeeId: null,
    profiles: ["OWNER"],
    agentConnection: { id: "connection", scopes: ["broccoli:read", "broccoli:write"] },
  });
  const { id } = await seed.agentToken({ userId: agent.user!.userId });

  await expect(agentTokenService(orm).revokeToken(agent, { id })).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "An agent cannot manage agent tokens.",
  });
});

test("refuses a caller without a user", async ({ orm }) => {
  await expect(agentTokenService(orm).createToken(SYSTEM, FACTORY)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only a signed-in person can manage their agent tokens.",
  });
});

test("using a token returns its creator, areas and access and notes the use", async ({
  orm,
  seed,
}) => {
  const owner = await seed.user({ email: "sam@example.com" });
  const { id, secret } = await seed.agentToken({
    userId: owner.id,
    modules: ["acme.example", "employees"],
    writeModules: ["acme.example"],
  });
  const service = agentTokenService(orm);

  const used = await service.useToken(SYSTEM, { secret });

  expect(used).toEqual({
    userId: owner.id,
    email: "sam@example.com",
    tokenId: id,
    modules: ["acme.example", "employees"],
    writeModules: ["acme.example"],
    permissions: [],
  });
  const [row] = await orm.select().from(agentTokens).where(eq(agentTokens.id, id));
  expect(row?.lastUsedAt).toEqual(new Date("2026-12-08T10:00:00Z"));
});

test("an expired token gives nothing", async ({ orm, seed }) => {
  const { secret } = await seed.agentToken({
    userId: OWNER.user!.userId,
    expiresAt: new Date("2026-12-08T09:59:59Z"),
  });

  expect(await agentTokenService(orm).useToken(SYSTEM, { secret })).toBeNull();
});

test("an unknown secret gives nothing", async ({ orm }) => {
  const secret = `broccoli_agent_${"a".repeat(43)}`;

  expect(await agentTokenService(orm).useToken(SYSTEM, { secret })).toBeNull();
});

test("create publishes a connection change for the person", async ({ orm, seed }) => {
  const userId = OWNER.user!.userId;
  await seed.user({ id: userId, email: "owner@example.com" });
  const { transact, events } = domainEvents(orm);

  await agentTokenService(orm, { transact }).createToken(OWNER, FACTORY);

  expect(events).toEqual([{ type: "agentAccess.connection_changed", payload: { userId } }]);
});

test("revoke publishes a connection change for the person", async ({ orm, seed }) => {
  const userId = OWNER.user!.userId;
  const { id } = await seed.agentToken({ userId });
  const { transact, events } = domainEvents(orm);

  await agentTokenService(orm, { transact }).revokeToken(OWNER, { id });

  expect(events).toEqual([{ type: "agentAccess.connection_changed", payload: { userId } }]);
});

test("deleting the person removes their tokens", async ({ orm, seed }) => {
  const userId = OWNER.user!.userId;
  const { secret } = await seed.agentToken({ userId });

  await orm.delete(user).where(eq(user.id, userId));

  expect(await orm.select().from(agentTokens).where(eq(agentTokens.userId, userId))).toEqual([]);
  expect(await agentTokenService(orm).useToken(SYSTEM, { secret })).toBeNull();
});

test("revoking a token waits for a call that holds it", async ({ orm, seed }) => {
  const userId = OWNER.user!.userId;
  const { id } = await seed.agentToken({ userId });
  const held = Promise.withResolvers<number>();
  const release = Promise.withResolvers<void>();
  const call = testTransactor(orm)(async (tx) => {
    await agentConnectionService(orm).holdConnection(SYSTEM, tx, {
      userId,
      clientId: AGENT_TOKEN_CLIENT_ID,
      connectionId: id,
    });
    const { rows } = await ormOf(tx).execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    held.resolve(rows[0]!.pid);
    await release.promise;
  });
  const holderPid = await held.promise;
  let revokeSettled = false;
  const revoke = Promise.allSettled([agentTokenService(orm).revokeToken(OWNER, { id })]).then(
    () => (revokeSettled = true),
  );

  try {
    await expect
      .poll(async () => {
        const { rows } = await orm.execute<{ waiting: boolean }>(sql`
          select exists (
            select from pg_stat_activity
            where datname = current_database()
              and ${holderPid} = any(pg_blocking_pids(pid))
          ) as waiting
        `);
        return revokeSettled || rows[0]!.waiting;
      })
      .toBe(true);
    expect(revokeSettled).toBe(false);
  } finally {
    release.resolve();
    await call;
    await revoke;
  }
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-08T10:00:00Z"));
});

afterEach(() => vi.useRealTimers());
