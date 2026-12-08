import {
  ADMIN,
  agentConnectionService,
  agentTokenService,
  expect,
  OWNER,
  signedIn,
  SYSTEM,
  test,
  testTransactor,
} from "#test/support";
import { AGENT_TOKEN_CLIENT_ID } from "../domain";

test("using a token returns its scopes with the token as the connection", async ({ orm, seed }) => {
  const userId = OWNER.user!.userId;
  const { id } = await seed.agentToken({ userId, access: "READ_ONLY" });

  const connection = await agentConnectionService(orm).useAgentConnection(SYSTEM, {
    userId,
    clientId: AGENT_TOKEN_CLIENT_ID,
    connectionId: id,
  });

  expect(connection).toMatchObject({ id: userId, connectionId: id, scopes: ["broccoli:read"] });
});

test("holding a live token returns its scopes", async ({ orm, seed }) => {
  const userId = OWNER.user!.userId;
  const { id } = await seed.agentToken({ userId, access: "READ_AND_WRITE" });

  const held = await testTransactor(orm)((tx) =>
    agentConnectionService(orm).holdConnection(SYSTEM, tx, {
      userId,
      clientId: AGENT_TOKEN_CLIENT_ID,
      connectionId: id,
    }),
  );

  expect(held).toEqual({ scopes: ["broccoli:read", "broccoli:write"] });
});

test("holding a revoked token gives nothing", async ({ orm, seed }) => {
  const userId = OWNER.user!.userId;
  const { id } = await seed.agentToken({ userId });
  await agentTokenService(orm).revokeToken(OWNER, { id });

  const held = await testTransactor(orm)((tx) =>
    agentConnectionService(orm).holdConnection(SYSTEM, tx, {
      userId,
      clientId: AGENT_TOKEN_CLIENT_ID,
      connectionId: id,
    }),
  );

  expect(held).toBeNull();
});

test("holding another person's token gives nothing", async ({ orm, seed }) => {
  const { id } = await seed.agentToken({ userId: ADMIN.user!.userId });

  const held = await testTransactor(orm)((tx) =>
    agentConnectionService(orm).holdConnection(SYSTEM, tx, {
      userId: OWNER.user!.userId,
      clientId: AGENT_TOKEN_CLIENT_ID,
      connectionId: id,
    }),
  );

  expect(held).toBeNull();
});

test("a password reset revokes the person's tokens", async ({ orm, seed }) => {
  const userId = OWNER.user!.userId;
  const { secret } = await seed.agentToken({ userId });

  await agentConnectionService(orm).endConnections(SYSTEM, {
    userId,
    reason: "ended_by_password_reset",
  });

  expect(await agentTokenService(orm).useToken(SYSTEM, { secret })).toBeNull();
});

test("disconnect leaves the person's tokens live", async ({ orm, seed }) => {
  const userId = OWNER.user!.userId;
  const { secret } = await seed.agentToken({ userId });
  await seed.agentConnection({ userId });

  await agentConnectionService(orm).disconnectMyAgent(OWNER);

  expect(await agentTokenService(orm).useToken(SYSTEM, { secret })).not.toBeNull();
});

test("the connection of a token call is the token", async ({ orm, seed }) => {
  const userId = signedIn(orm, { employeeId: null, profiles: ["OWNER"] }).user!.userId;
  const { id } = await seed.agentToken({ userId });
  const tokenCall = signedIn(orm, {
    employeeId: null,
    profiles: ["OWNER"],
    agentConnection: { id, scopes: ["broccoli:read"] },
  });

  const connection = await agentConnectionService(orm).readConnectionOfCall(tokenCall);

  expect(connection).toEqual({ id, clientId: AGENT_TOKEN_CLIENT_ID });
});

test("the connection of an OAuth call is its connection", async ({ orm, seed }) => {
  const userId = signedIn(orm, { employeeId: null, profiles: ["OWNER"] }).user!.userId;
  const { clientId, connectionId } = await seed.agentConnection({ userId });
  const oauthCall = signedIn(orm, {
    employeeId: null,
    profiles: ["OWNER"],
    agentConnection: { id: connectionId, scopes: ["broccoli:read"] },
  });

  const connection = await agentConnectionService(orm).readConnectionOfCall(oauthCall);

  expect(connection).toEqual({ id: connectionId, clientId });
});
