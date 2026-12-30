import { PassThrough } from "node:stream";
import { sql } from "drizzle-orm";
import { beforeAll } from "vitest";
import {
  streamUpload,
  expectEmptyUpload,
  uploadLink,
  uploadPackage,
  connectAgent,
  expect,
  modulePackages,
  sandboxAgentTest as test,
  sandboxExampleArchive,
  storedFileIds,
  type Browser,
} from "#test/support";

let bytes: Buffer<ArrayBuffer>;
beforeAll(() => {
  bytes = sandboxExampleArchive().bytes;
}, 60_000);

const expired = { error: "This upload link has expired or was already used." };
const limit = 16 * 1024 * 1024;

test("the submission command gives curl the ticket through standard input", async ({
  env,
  slotAgent,
  orm,
}) => {
  const { ticket, command, url, expiresAt } = await uploadLink(env, slotAgent.accessToken);
  expect(url).toBe(env.url + "/api/module-packages");
  expect(
    command ===
      `printf 'Authorization: Bearer %s\\n' '${ticket}' | curl -sS --fail-with-body -H @- -H 'content-type: application/gzip' --data-binary @dist/broccoli-module.tgz ${url}`,
  ).toBe(true);
  expect(new Date(expiresAt).toISOString()).toBe(expiresAt);
  const calls = await orm.execute(
    sql`select row_to_json(a)::text as activity from agent_activity a where tool='sandbox_submit_candidate'`,
  );
  expect(calls.rows).toHaveLength(1);
  expect(calls.rows.some((r) => String(r.activity).includes(ticket))).toBe(false);
});

test.for(["invalid", "ended", "reconnected", "read-only"] as const)(
  "checks a %s ticket or connection before the body limit",
  async (kind, { env, slotAgent, orm }) => {
    const link = await uploadLink(env, slotAgent.accessToken);
    const { browser, clientId } = slotAgent;
    if (kind === "ended" || kind === "reconnected") await disconnect(browser);
    let lastUsedAt: Date | undefined;
    if (kind === "reconnected") {
      await connectAgent(env, browser, {
        clientId,
        scope: "broccoli:read broccoli:write offline_access",
      });
      await env.ageAgentConnection(slotAgent.user.id, 1);
      lastUsedAt = await env.readAgentConnectionLastUsedAt(slotAgent.user.id);
    }
    if (kind === "read-only")
      await orm.execute(
        sql`update oauth_consent set scopes=array['broccoli:read'] where client_id=${clientId}`,
      );
    const response = await uploadPackage(
      link.url,
      kind === "invalid" ? "invalid" : link.ticket,
      Buffer.alloc(limit + 1),
    );
    expect(response.status).toBe(kind === "read-only" ? 403 : 401);
    expect(await response.json()).toEqual(
      kind === "read-only"
        ? { error: "Allow your agent to change things in Broccoli first." }
        : expired,
    );
    if (lastUsedAt)
      expect(await env.readAgentConnectionLastUsedAt(slotAgent.user.id)).toEqual(lastUsedAt);
    await expectEmptyUpload(orm);
  },
);

test("refuses Content-Encoding gzip before storing bytes or consuming the ticket", async ({
  env,
  slotAgent,
  orm,
}) => {
  const { url, ticket } = await uploadLink(env, slotAgent.accessToken);
  const response = await uploadPackage(url, ticket, bytes, { "content-encoding": "gzip" });
  expect(response.status).toBe(415);
  await expectEmptyUpload(orm);
  expect((await uploadPackage(url, ticket, bytes)).status).toBe(201);
});

test("a committed ticket expires and a fresh ticket for the same archive returns the original package", async ({
  env,
  slotAgent,
  orm,
}) => {
  const { url, ticket } = await uploadLink(env, slotAgent.accessToken);
  const created = await uploadPackage(url, ticket, bytes);
  expect(created.status).toBe(201);
  const original: unknown = await created.json();
  const retry = await uploadPackage(url, ticket, bytes);
  expect(retry.status).toBe(401);
  expect(await retry.json()).toEqual(expired);
  const fresh = await uploadLink(env, slotAgent.accessToken);
  const existing = await uploadPackage(url, fresh.ticket, bytes);
  expect(existing.status).toBe(200);
  expect(await existing.json()).toEqual(original);
  expect(await storedFileIds(orm)).toHaveLength(1);
  expect(await orm.select().from(modulePackages)).toHaveLength(1);
});

test("the answer says how much code the package adds to the first page", async ({
  env,
  slotAgent,
}) => {
  const { url, ticket } = await uploadLink(env, slotAgent.accessToken);

  const response = await uploadPackage(url, ticket, bytes);
  const answer = (await response.json()) as { startupBytes: number; warnings: string[] };

  // With its page, which loads later, Example is over 1 kB.
  expect(answer.startupBytes).toBeLessThan(1000);
  expect(answer.warnings).toEqual([]);
});

test("only one of two concurrent uses of the same ticket commits", async ({
  env,
  slotAgent,
  orm,
}) => {
  const { url, ticket } = await uploadLink(env, slotAgent.accessToken);
  const [a, b] = await Promise.all([
    uploadPackage(url, ticket, bytes),
    uploadPackage(url, ticket, bytes),
  ]);
  expect([a.status, b.status].sort()).toEqual([201, 401]);
  expect(await (a.status === 401 ? a : b).json()).toEqual(expired);
  expect(await storedFileIds(orm)).toHaveLength(1);
  expect(await orm.select().from(modulePackages)).toHaveLength(1);
  expect((await orm.execute(sql`select jti from managed_ticket`)).rows).toHaveLength(1);
});

test("a spent ticket is refused before an oversized retry is read", async ({
  env,
  slotAgent,
  orm,
}) => {
  const { url, ticket } = await uploadLink(env, slotAgent.accessToken);
  expect((await uploadPackage(url, ticket, bytes)).status).toBe(201);
  const before = await orm.select().from(modulePackages);
  const response = await uploadPackage(url, ticket, Buffer.alloc(limit + 1));
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual(expired);
  expect(await orm.select().from(modulePackages)).toEqual(before);
  expect(await storedFileIds(orm)).toEqual([before[0]!.fileId]);
});

test("a connection ended while the package is arriving cannot commit it", async ({
  env,
  slotAgent,
  orm,
}) => {
  const { url, ticket } = await uploadLink(env, slotAgent.accessToken);
  await env.ageAgentConnection(slotAgent.user.id, 1);
  const previous = await env.readAgentConnectionLastUsedAt(slotAgent.user.id);
  const body = new PassThrough();
  const pending = streamUpload(url, ticket, body);
  try {
    body.write(bytes.subarray(0, 1));
    await expect
      .poll(() => env.readAgentConnectionLastUsedAt(slotAgent.user.id))
      .not.toEqual(previous);
    await disconnect(slotAgent.browser);
  } finally {
    body.end(bytes.subarray(1));
  }
  const response = await pending;
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual(expired);
  await expectEmptyUpload(orm);
});

async function disconnect(browser: Browser) {
  const response = await browser.graphql(
    "mutation { mcpAgents { disconnect { endedAgentConnection { id } } } }",
  );
  expect(await response.json()).toMatchObject({
    data: {
      mcpAgents: { disconnect: { endedAgentConnection: { id: expect.any(String) as string } } },
    },
  });
}
