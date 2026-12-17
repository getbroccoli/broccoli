// @module-tag slow
import { readFile } from "node:fs/promises";
import { request, type IncomingMessage, type RequestOptions } from "node:http";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import {
  expect,
  nextSandboxRun,
  preparedSandboxTest as test,
  runnerSlot,
  sandboxHost,
  sandboxGraphql,
  sandboxSignIn,
  sessionCookieOf,
  signSandboxTicket,
  waitForRun,
} from "#test/support";

test("refuses a service worker before the sandbox child receives it", async ({
  live,
  prepared,
}) => {
  const slot = await runnerSlot(live);
  await slot.start({ childCommandEnv: { ...slot.childCommandEnv, NODE_OPTIONS: recordRequests } });
  await waitForRun(live, prepared.runId, "READY");
  const path = "/isolation-check.js";
  const record = join(slot.runsFolder, prepared.runId, "browser-requests");
  const response = await askRunner(slot.ingress, { path, headers: { "service-worker": "script" } });
  expect(response.statusCode).toBe(404);
  expect(await readFile(record, "utf8")).toBe("");
  await askRunner(slot.ingress, { path });
  expect(await readFile(record, "utf8")).toBe(path + " []\n");
});

test("keeps the previous run's session cookie out of the next child's signed-out request", async ({
  live,
  orm,
  prepared,
}) => {
  const previousHost = `${prepared.runId}.runs.test`;
  const publicUrl = "https://" + previousHost;
  const first = await sandboxHost(live, prepared, { publicUrl });
  const ticket = signSandboxTicket(
    { ...prepared, userId: live.owner.user!.userId },
    first.sandboxKey,
    new Date(),
  );
  const signedIn = await sandboxSignIn(first.url, ticket, publicUrl);
  expect(signedIn.status).toBe(303);
  const cookie = sessionCookieOf(signedIn);
  expect(cookie).toBeDefined();
  expect(await sandboxGraphql(first.url, "{ me { id } }", cookie)).toEqual({
    data: { me: { id: live.owner.user!.userId } },
  });
  await first.stop();
  await live.end(prepared.runId);
  const runId = await nextSandboxRun(orm, prepared.runId);
  await live.prepare(runId);
  const slot = await runnerSlot(live, true);
  await slot.start({ childCommandEnv: { ...slot.childCommandEnv, NODE_OPTIONS: recordRequests } });
  await waitForRun(live, runId, "READY");
  const path = "/api/graphql";
  const record = join(slot.runsFolder, runId, "browser-requests");
  expect(
    (await askRunner(slot.ingress, { path, headers: { host: previousHost } })).statusCode,
  ).toBe(421);
  expect(await readFile(record, "utf8")).toBe("");
  const response = await askRunner(
    slot.ingress,
    {
      path,
      method: "POST",
      headers: { host: `${runId}.runs.test`, cookie, "content-type": "application/json" },
    },
    JSON.stringify({ query: "{ me { id } }" }),
  );
  expect(response.statusCode).toBe(200);
  expect(JSON.parse(response.body)).toEqual({ data: { me: null } });
  expect(await readFile(record, "utf8")).toBe("/api/graphql []\n");
});

const recordRequests =
  "--import=" + new URL("../support/recordSandboxRequests.mjs", import.meta.url).href;

async function askRunner(socketPath: string, options: RequestOptions, body?: string) {
  const response = await new Promise<IncomingMessage>((resolve, reject) =>
    request({ socketPath, ...options }, resolve)
      .once("error", reject)
      .end(body),
  );
  return { statusCode: response.statusCode, body: await text(response) };
}
