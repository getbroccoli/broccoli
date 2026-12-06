import { channel } from "node:diagnostics_channel";
import { readFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { PassThrough } from "node:stream";
import { eq, sql } from "drizzle-orm";
import { beforeAll, onTestFinished } from "vitest";
import { buildExampleVersion } from "@broccoli/module-example/testing";
import {
  streamUpload,
  uploadLink,
  uploadPackage,
  expect,
  expectBlockedBy,
  sandboxAgentTest as test,
  user,
} from "#test/support";

let bytes: Buffer<ArrayBuffer>;
beforeAll(() => {
  bytes = Buffer.from(readFileSync(buildExampleVersion({ version: "0.1.0" }).path));
}, 60_000);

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

test("an upload whose client leaves during the link check takes no slot", async ({
  env,
  slotAgent,
  orm,
}) => {
  const [gone, first, second] = await Promise.all(
    [1, 2, 3].map(() => uploadLink(env, slotAgent.accessToken)),
  );
  const leaving = serverSideOf(gone!.ticket);
  const controller = new AbortController();
  const noted = () => connectionUsedAt(orm, slotAgent.user.id);
  const before = await noted();
  await orm.transaction(async (tx) => {
    // The link check notes the connection's use, so it waits on this row.
    await tx.execute(
      sql`select id from oauth_consent where user_id = ${slotAgent.user.id} for update`,
    );
    const {
      rows: [row],
    } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    const abort = uploadPackage(gone!.url, gone!.ticket, bytes, {}, controller.signal);
    await expectBlockedBy(orm, row!.pid);
    controller.abort();
    await expect(abort).rejects.toMatchObject({ name: "AbortError" });
    await expect.poll(() => leaving.request()?.destroyed).toBe(true);
  });
  // Its link check resumes and notes the use; only reads and no slot are left after that.
  await expect.poll(noted).not.toEqual(before);

  expect(await storingTogether(env, orm, slotAgent.user.id, [first!, second!])).toEqual([200, 201]);
});

test("an upload whose client leaves while it is stored keeps its slot until storing ends", async ({
  env,
  slotAgent,
  orm,
}) => {
  const [gone, staying, probe, later] = await Promise.all(
    [1, 2, 3, 4].map(() => uploadLink(env, slotAgent.accessToken)),
  );
  const leaving = serverSideOf(gone!.ticket);
  const controller = new AbortController();
  let stays!: Promise<Response>;
  await orm.transaction(async (tx) => {
    // Storing waits on the person's row.
    await tx.select({ id: user.id }).from(user).where(eq(user.id, slotAgent.user.id)).for("update");
    const abort = uploadPackage(gone!.url, gone!.ticket, bytes, {}, controller.signal);
    stays = uploadPackage(staying!.url, staying!.ticket, bytes);
    await expect.poll(() => waitingOnLocks(orm)).toBe(2);
    controller.abort();
    await expect(abort).rejects.toMatchObject({ name: "AbortError" });
    await expect.poll(() => leaving.request()?.destroyed).toBe(true);

    const busy = await uploadPackage(probe!.url, probe!.ticket, bytes);
    expect(busy.status).toBe(503);
  });
  expect((await stays).status).toBeOneOf([200, 201]);
  await expect
    .poll(async () => (await uploadPackage(later!.url, later!.ticket, bytes)).status)
    .toBe(200);
});

/** The server's side of the upload with this ticket, once it arrives. */
function serverSideOf(ticket: string) {
  const requests = channel("http.server.request.start");
  let request: IncomingMessage | undefined;
  const observe = (message: unknown) => {
    const arrived = (message as { request: IncomingMessage }).request;
    if (arrived.headers.authorization === `Bearer ${ticket}`) request = arrived;
  };
  requests.subscribe(observe);
  // Also when the test fails before it ends.
  onTestFinished(() => {
    requests.unsubscribe(observe);
  });
  return { request: () => request };
}

/** Starts the uploads while the person's row is locked, so both are admitted and waiting at once. */
async function storingTogether(
  env: { url: string },
  orm: Parameters<typeof expectBlockedBy>[0],
  userId: string,
  links: { url: string; ticket: string }[],
) {
  const uploads: Promise<Response>[] = [];
  await orm.transaction(async (tx) => {
    await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for("update");
    for (const link of links) uploads.push(uploadPackage(link.url, link.ticket, bytes));
    await expect.poll(() => waitingOnLocks(orm)).toBe(links.length);
  });
  return (await Promise.all(uploads)).map((response) => response.status).sort();
}

async function waitingOnLocks(orm: Parameters<typeof expectBlockedBy>[0]) {
  const { rows } = await orm.execute<{ n: number }>(
    sql`select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
  );
  return rows[0]!.n;
}

async function connectionUsedAt(orm: Parameters<typeof expectBlockedBy>[0], userId: string) {
  const { rows } = await orm.execute<{ used: string }>(
    sql`select updated_at::text as used from oauth_consent where user_id = ${userId}`,
  );
  return rows.map(({ used }) => used);
}
