import { eq } from "drizzle-orm";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";
import type { Orm } from "@getbroccoli/sdk/db";

import {
  agentConnectionService,
  agentTokenService,
  employeeDirectory,
  expect,
  test,
} from "#test/support";
import { user } from "../../auth";
import { userPermissionProfiles } from "../../security";
import { AGENT_TOKEN_CLIENT_ID } from "../domain";
import { agentSecurityResolver } from "./agentTokenCheck";

const ORIGIN = "https://broccoli.example";

test("a read-only token acts as its creator with read scope and its areas", async ({
  orm,
  seed,
}) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { id, secret } = await seed.agentToken({
    userId: sam.id,
    modules: ["acme.example"],
    writeModules: [],
  });

  const checked = await resolverOf(orm).ofToken(bearer(secret), ORIGIN);

  expect(checked).toMatchObject({
    clientId: AGENT_TOKEN_CLIENT_ID,
    scopes: new Set(["broccoli:read"]),
    reach: new Set(["acme.example"]),
    security: { user: { userId: sam.id }, agentConnection: { id } },
  });
});

test("one token writes in one area and only reads in another", async ({ orm, seed }) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { secret } = await seed.agentToken({
    userId: sam.id,
    modules: ["acme.example", "employees"],
    writeModules: ["acme.example"],
  });

  const inExample = await resolverOf(orm).ofToken(bearer(secret), ORIGIN, "acme.example");
  const inPeople = await resolverOf(orm).ofToken(bearer(secret), ORIGIN, "employees");

  expect(inExample).toMatchObject({ scopes: new Set(["broccoli:read", "broccoli:write"]) });
  expect(inPeople).toMatchObject({ scopes: new Set(["broccoli:read"]) });
});

test("a revoked token is refused as invalid", async ({ orm, seed }) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { secret } = await seed.agentToken({ userId: sam.id, revokedAt: new Date() });

  expect(await resolverOf(orm).ofToken(bearer(secret), ORIGIN)).toEqual({
    refusal: "INVALID_TOKEN",
  });
});

test("an expired token is refused as invalid", async ({ orm, seed }) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { secret } = await seed.agentToken({
    userId: sam.id,
    expiresAt: new Date(Date.now() - 1000),
  });

  expect(await resolverOf(orm).ofToken(bearer(secret), ORIGIN)).toEqual({
    refusal: "INVALID_TOKEN",
  });
});

test("an unknown token is refused as invalid", async ({ orm }) => {
  const secret = `broccoli_agent_${"a".repeat(43)}`;

  expect(await resolverOf(orm).ofToken(bearer(secret), ORIGIN)).toEqual({
    refusal: "INVALID_TOKEN",
  });
});

test("a deleted person's token is refused as invalid", async ({ orm, seed }) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { secret } = await seed.agentToken({ userId: sam.id });
  await orm.delete(user).where(eq(user.id, sam.id));

  expect(await resolverOf(orm).ofToken(bearer(secret), ORIGIN)).toEqual({
    refusal: "INVALID_TOKEN",
  });
});

test("a profile the creator loses is gone from the token's next call", async ({ orm, seed }) => {
  const sam = await seed.user({ email: "sam@example.com", permissionProfiles: ["ADMIN"] });
  const { secret } = await seed.agentToken({ userId: sam.id });
  const resolver = resolverOf(orm);
  const before = await resolver.ofToken(bearer(secret), ORIGIN);

  await orm.delete(userPermissionProfiles).where(eq(userPermissionProfiles.userId, sam.id));
  const after = await resolver.ofToken(bearer(secret), ORIGIN);

  expect(before).toMatchObject({
    security: { user: { permissionProfiles: expect.arrayContaining(["ADMIN"]) as unknown } },
  });
  expect(after).toMatchObject({ security: { user: { permissionProfiles: ["EMPLOYEE"] } } });
});

test("a link of a revoked token is refused as ended", async ({ orm, seed }) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { id } = await seed.agentToken({ userId: sam.id, revokedAt: new Date() });

  const checked = await resolverOf(orm).ofConnection({
    userId: sam.id,
    clientId: AGENT_TOKEN_CLIENT_ID,
    connectionId: id,
  });

  expect(checked).toEqual({ refusal: "CONNECTION_ENDED" });
});

function resolverOf(orm: Orm) {
  return agentSecurityResolver(
    { current: () => Promise.resolve(null) },
    orm,
    { directory: employeeDirectory(orm), profiles: PERMISSION_PROFILES },
    { connections: agentConnectionService(orm), tokens: agentTokenService(orm) },
  );
}

function bearer(secret: string) {
  return { authorization: `Bearer ${secret}` };
}
