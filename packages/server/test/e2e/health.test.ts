import { onTestFinished } from "vitest";

import {
  expect,
  fetchReadiness,
  startDisconnectingProxy,
  startTestBroccoliServer,
  test,
  waitForStartup,
} from "#test/support";

test("reports the process as alive", async ({ env }) => {
  const response = await fetch(`${env.url}/healthz`);

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

test("reports ready once startup has finished", async ({ env }) => {
  const response = await fetch(`${env.url}/readyz`);

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ready" });
});

test("reports unavailable when the database cannot be reached", async ({ databaseUrl }) => {
  const proxy = await startDisconnectingProxy(databaseUrl);
  onTestFinished(() => proxy.disconnect());
  const server = await startTestBroccoliServer(proxy.url);
  onTestFinished(() => server.stop());

  expect(await waitForStartup(server)).toEqual({ httpStatus: 200, status: "ready" });

  await proxy.disconnect();

  expect(await fetchReadiness(server)).toEqual({ httpStatus: 503, status: "unavailable" });
});
