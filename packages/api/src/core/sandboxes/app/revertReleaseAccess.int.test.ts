import { randomUUID } from "node:crypto";
import { sql, type Orm } from "@getbroccoli/sdk/db";

import { expect, liveWithRequestedRelease, test } from "#test/support";
import { oauthAccessToken, oauthRefreshToken, session } from "../../auth";

test("a revert signs everyone out and ends every agent token and connection, keeping people and passwords as they were", async ({
  orm,
  databaseUrl,
  transact,
  seed,
}) => {
  const person = await seed.user({ email: "person@example.com", password: "before-release" });
  const removed = await seed.user({ email: "removed@example.com" });
  const { clientId } = await seed.agentConnection({ userId: person.id });
  await seedSignIn(orm, person.id, clientId);
  await seed.agentToken({ userId: person.id });
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  const people = await peopleAndPasswords(orm);
  await live.confirm(await live.activate());
  await seedSignIn(orm, person.id, clientId);
  await seed.agentToken({ userId: person.id, name: "After release" });
  await orm.execute(sql`update account set password = 'changed after release'`);
  await orm.execute(sql`delete from "user" where id = ${removed.id}`);
  await live.requestRevert(transact, live.pending.releaseId!);

  await live.start();

  expect(await signInAuthority(orm)).toEqual({
    sessions: 0,
    accessTokens: 0,
    refreshTokens: 0,
    connections: 0,
    liveAgentTokens: 0,
  });
  expect(await peopleAndPasswords(orm)).toEqual(people);
});

/** A browser session and the OAuth access and refresh tokens its agent was issued in it. */
async function seedSignIn(orm: Orm, userId: string, clientId: string) {
  const sessionId = randomUUID();
  const refreshId = randomUUID();
  const expiresAt = new Date("2099-01-01T00:00:00Z");
  const createdAt = new Date();
  const scopes = ["broccoli:read", "offline_access"];
  await orm.insert(session).values({ id: sessionId, userId, token: randomUUID(), expiresAt });
  await orm.insert(oauthRefreshToken).values({
    id: refreshId,
    token: randomUUID(),
    clientId,
    sessionId,
    userId,
    expiresAt,
    createdAt,
    scopes,
  });
  await orm.insert(oauthAccessToken).values({
    id: randomUUID(),
    token: randomUUID(),
    clientId,
    sessionId,
    userId,
    refreshId,
    expiresAt,
    createdAt,
    scopes,
  });
}

/** What sign-in and agent calls accept: sessions, OAuth tokens, agent consents and live agent tokens. */
async function signInAuthority(orm: Orm) {
  const { rows } = await orm.execute(sql`
    select (select count(*) from session)::int as sessions,
      (select count(*) from oauth_access_token)::int as "accessTokens",
      (select count(*) from oauth_refresh_token)::int as "refreshTokens",
      (select count(*) from oauth_consent)::int as connections,
      (select count(*) from agent_tokens where revoked_at is null)::int as "liveAgentTokens"`);
  return rows[0];
}

async function peopleAndPasswords(orm: Orm) {
  const { rows } = await orm.execute(sql`
    select u.*, a.password from "user" u left join account a on a.user_id = u.id order by u.id`);
  return rows;
}
