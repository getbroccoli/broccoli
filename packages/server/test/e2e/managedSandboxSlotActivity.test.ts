// @module-tag slow
import { join } from "node:path";
import { selfHostedSlots } from "@getbroccoli/api";
import {
  startSimpleHttpServer,
  unixSocketControlTransport,
  unixSocketReadoutTransport,
} from "@getbroccoli/api/testing";
import { onTestFinished } from "vitest";

import {
  expect,
  freePort,
  preparedSandboxTest as test,
  SYSTEM,
  tempSandboxFolder,
} from "#test/support";

test("relaying a page on a managed fixed site leaves the ready run's last use unchanged", async ({
  live,
  prepared,
  seed,
}) => {
  await seed.assignment();
  const claim = await live.control.claim(SYSTEM, "AGENT");
  expect(await live.control.reportRunState(SYSTEM, claim!.credential, { state: "READY" })).toBe(
    true,
  );
  const child = await startSimpleHttpServer((req, res) => {
    if (req.url === "/demo" && req.headers.cookie === "demo=owner") res.end("Demo page");
    else res.writeHead(403).end();
  });
  onTestFinished(() => child.stop());
  const slotFolder = await tempSandboxFolder();
  const port = await freePort();
  const composition = selfHostedSlots({
    slots: [
      {
        slot: "AGENT",
        slotFolder,
        port,
        site: { fixedOrigin: "https://agent.example.com" },
        reach: {
          control: unixSocketControlTransport(join(slotFolder, "control.sock")),
          ingress: { host: "127.0.0.1", port: Number(new URL(child.url).port) },
          readout: unixSocketReadoutTransport(join(slotFolder, "readout.sock"), () =>
            Promise.resolve(null),
          ),
        },
      },
    ],
    release: live.dependencies.release,
    admission: live.dependencies.admission,
    packages: live.dependencies.packages,
    databases: live.dependencies.databases,
    prepareCommand: [],
  });
  const listener = await composition.slots({ ...live.dependencies, dataDir: slotFolder }).listen();
  onTestFinished(() => listener.close());
  const readSandbox = () => live.service.read(live.owner, prepared.sandboxId);
  const before = (await readSandbox()).lastUsedAt;

  const response = await fetch(`http://127.0.0.1:${port}/demo`, {
    headers: { cookie: "demo=owner" },
  });
  expect(await response.text()).toBe("Demo page");
  expect(await readSandbox()).toMatchObject({
    run: { id: prepared.runId, state: "READY" },
    lastUsedAt: before,
  });
});
