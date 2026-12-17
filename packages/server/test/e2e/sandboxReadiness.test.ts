// @module-tag slow
import { once } from "node:events";
import { get, type IncomingMessage } from "node:http";
import { connect } from "node:net";
import { join } from "node:path";
import { onTestFinished } from "vitest";
import { selfHostedSlots } from "@getbroccoli/api";

import {
  expect,
  freePort,
  holdStartupTable,
  listenForEcho,
  preparedSandboxTest as test,
  runnerSlot,
  startTestBroccoliServer,
  SYSTEM,
  tempSandboxFolder,
  waitForRun,
  waitForStartup,
  type ControlTransport,
} from "#test/support";

test("serves through ingress as soon as live has the run ready, before the runner hears back", async ({
  prepared,
  live,
}) => {
  const slot = await runnerSlot(live);
  const answered = Promise.withResolvers<void>();
  const control: ControlTransport = {
    ...slot.control,
    send: async (request) => {
      const response = await slot.control.send(request);
      if (request.path === "/v1/run/state") await answered.promise;
      return response;
    },
  };
  await slot.start({ control });
  onTestFinished(() => answered.resolve());
  await waitForRun(live, prepared.runId, "READY");

  const response = await new Promise<IncomingMessage>((resolve, reject) =>
    get({ socketPath: slot.ingress, path: "/readyz" }, resolve).once("error", reject),
  );

  expect(response.statusCode).toBe(200);
  response.resume();
});

test("a claim closes the slot port's open connections before live rereads the run", async ({
  databaseUrl,
  live,
  prepared,
}) => {
  const run = await live.control.claim(SYSTEM, "AGENT");
  expect(await live.control.reportRunState(SYSTEM, run!.credential, { state: "READY" })).toBe(true);
  const slotFolder = await tempSandboxFolder();
  await listenForEcho(join(slotFolder, "ingress.sock"));
  const port = await freePort();
  const slot = selfHostedSlots({
    admission: live.dependencies.admission,
    slots: [{ slot: "AGENT", slotFolder, port }],
    release: live.dependencies.release,
    packages: live.dependencies.packages,
    prepareCommand: [process.execPath, "-e", "process.exit(0)"],
  });
  let events!: ReturnType<typeof slot.slots>["events"];
  const server = await startTestBroccoliServer(databaseUrl, {
    sandboxSlots: {
      ...slot,
      slots: (core) => {
        const configured = slot.slots(core);
        events = configured.events;
        return configured;
      },
    },
  });
  onTestFinished(() => server.stop());
  await waitForStartup(server);
  const browser = connect(port, "127.0.0.1");
  browser.write(Buffer.from([0xa5]));
  await once(browser, "data");
  const closed = once(browser, "close");
  const lock = await holdStartupTable(databaseUrl, "sandbox_runs");
  onTestFinished(() => lock.release());

  const claimed = events["sandboxes.run_claimed"]!({ slot: "AGENT", runId: prepared.runId });

  await closed;
  await lock.release();
  await claimed;
});
