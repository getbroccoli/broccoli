import { channel } from "node:diagnostics_channel";
import { readFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { PassThrough, Readable } from "node:stream";
import { eq, sql } from "drizzle-orm";
import { beforeAll } from "vitest";
import { buildFleetVersion } from "@broccoli/module-fleet/testing";
import {
  expectEmptyUpload,
  uploadLink,
  uploadPackage,
  connectAgent,
  expect,
  expectBlockedBy,
  modulePackages,
  sandboxAgentTest as test,
  storedFileIds,
  user,
  type Browser,
} from "#test/support";

let bytes: Buffer<ArrayBuffer>;
beforeAll(() => {
  bytes = Buffer.from(readFileSync(buildFleetVersion({ version: "0.1.0" }).path));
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
    if (kind === "reconnected")
      await connectAgent(env, browser, {
        clientId,
        scope: "broccoli:read broccoli:write offline_access",
      });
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

test("a third upload can retry once the two admitted uploads finish", async ({
  env,
  slotAgent,
  orm,
}) => {
  const links = await Promise.all([1, 2, 3].map(() => uploadLink(env, slotAgent.accessToken)));
  const uploads: Promise<Response>[] = [];
  await orm
    .transaction(async (tx) => {
      await tx
        .select({ id: user.id })
        .from(user)
        .where(eq(user.id, slotAgent.user.id))
        .for("update");
      const {
        rows: [row],
      } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
      for (const link of links.slice(0, 2))
        uploads.push(uploadPackage(link.url, link.ticket, bytes));
      await expect
        .poll(
          async () =>
            (
              await orm.execute<{ n: number }>(
                sql`select count(*)::int as n from pg_stat_activity where datname=current_database() and wait_event_type='Lock' and query ilike '%for update%' and pid<>${row!.pid}`,
              )
            ).rows[0]!.n,
        )
        .toBe(2);
      const third = links[2]!;
      const busy = await uploadPackage(third.url, third.ticket, bytes);
      expect(busy.status).toBe(503);
      expect(await busy.json()).toEqual({
        error: "Broccoli is reading other packages; try again in a minute.",
      });
    })
    .finally(async () => {
      await Promise.allSettled(uploads);
    });
  expect((await Promise.all(uploads)).map((r) => r.status).sort()).toEqual([200, 201]);
  const third = links[2]!;
  expect((await uploadPackage(third.url, third.ticket, bytes)).status).toBe(200);
});

test("aborting an admitted upload frees its slot while another upload is still active", async ({
  env,
  slotAgent,
  orm,
}) => {
  const [active, cancelled, next] = await Promise.all(
    [1, 2, 3].map(() => uploadLink(env, slotAgent.accessToken)),
  );
  let pending!: Promise<Response>;
  await orm
    .transaction(async (tx) => {
      await tx
        .select({ id: user.id })
        .from(user)
        .where(eq(user.id, slotAgent.user.id))
        .for("update");
      const {
        rows: [row],
      } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
      pending = uploadPackage(active!.url, active!.ticket, bytes);
      await expectBlockedBy(orm, row!.pid);
      const tryNext = async () => {
        const response = await uploadPackage(
          next!.url,
          next!.ticket,
          Buffer.from("service request"),
        );
        await response.text();
        return response.status;
      };
      const controller = new AbortController();
      const body = new PassThrough();
      const requests = channel("http.server.request.start");
      let incoming: IncomingMessage | undefined;
      const observe = (message: unknown) => {
        const { request } = message as { request: IncomingMessage };
        if (request.headers.authorization === `Bearer ${cancelled!.ticket}`) incoming = request;
      };
      requests.subscribe(observe);
      const abort = streamUpload(cancelled!.url, cancelled!.ticket, body, controller.signal);
      try {
        body.write(bytes.subarray(0, 1));
        // The server reads this byte only after the upload holds its slot.
        await expect.poll(() => incoming?.readableDidRead).toBe(true);
        expect(await tryNext()).toBe(503);
      } finally {
        requests.unsubscribe(observe);
        controller.abort();
        body.destroy();
        await expect(abort).rejects.toMatchObject({ name: "AbortError" });
      }
      await expect.poll(tryNext).toBe(400);
    })
    .finally(async () => {
      await Promise.allSettled([pending]);
    });
  expect((await pending).status).toBe(201);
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

function streamUpload(
  url: string,
  ticket: string,
  stream: PassThrough,
  signal = AbortSignal.timeout(10_000),
) {
  const init: RequestInit & { duplex: "half" } = {
    method: "POST",
    headers: { authorization: "Bearer " + ticket, "content-type": "application/gzip" },
    body: Readable.toWeb(stream) as ReadableStream<Uint8Array<ArrayBuffer>>,
    duplex: "half",
    signal,
  };
  return fetch(url, init);
}
