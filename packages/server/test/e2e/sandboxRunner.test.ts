import { once } from "node:events";
import { access, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { get } from "node:http";
import { connect } from "node:net";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import { onTestFinished } from "vitest";
import {
  expect,
  preparedSandboxTest as test,
  sandboxTest,
  readRunnerHealth,
  runnerSlot,
  sandboxes,
  sandboxRuns,
  waitForRun,
  type ControlTransport,
  type ClaimedRun,
} from "#test/support";

sandboxTest(
  "closes ingress without sending bytes when the slot has no ready run",
  async ({ live }) => {
    const slot = await runnerSlot(live);
    await slot.start();
    await expect.poll(() => exists(slot.ingress)).toBe(true);
    const socket = connect(slot.ingress);
    const chunks: Buffer[] = [];
    socket.on("data", (chunk) => chunks.push(chunk));
    await once(socket, "close");
    expect(Buffer.concat(chunks).length).toBe(0);
  },
);

test.for([false, true])(
  "writes a private key and passes only the run environment (dedicated host %s)",
  async (dedicated, { prepared, live }) => {
    const slot = await runnerSlot(live, dedicated);
    let childEnv: Record<string, string> = {};
    let sandboxKey = "";
    await slot.start({
      control: {
        ...slot.control,
        send: async (request) => {
          const response = await slot.control.send(request);
          if (request.path === "/v1/run/secrets" && response.status === 200)
            sandboxKey = (response.body as { sandboxKey: string }).sandboxKey;
          return response;
        },
      },
      launcher: {
        ...slot.launcher,
        start: (env, cwd) => {
          childEnv = env;
          return slot.launcher.start(env, cwd);
        },
      },
    });
    await waitForRun(live, prepared.runId, "READY");
    const folder = join(slot.runsFolder, prepared.runId);
    const key = join(folder, "secrets", "encryption-key");
    expect((await stat(key)).mode & 0o777).toBe(0o600);
    expect((await stat(slot.ingress)).mode & 0o777).toBe(0o660);
    expect((await stat(join(slot.slotFolder, "slot-credential"))).mode & 0o777).toBe(0o640);
    expect(Object.keys(childEnv).sort()).toEqual(
      [
        "BROCCOLI_MODE",
        "SANDBOX_ID",
        "SANDBOX_RUN_ID",
        "SANDBOX_SLOT",
        ...(dedicated ? ["SANDBOX_PUBLIC_URL"] : []),
        "SANDBOX_READOUT_TOKEN",
        "SANDBOX_NAME",
        "SANDBOX_RELEASE",
        "DATABASE_URL",
        "DATA_DIR",
        "PORT",
        "NODE_ENV",
        "LOG_LEVEL",
      ].sort(),
    );
    expect(childEnv.DATA_DIR).toBe(folder);
    expect(childEnv.BROCCOLI_MODE).toBe("sandbox");
    expect(childEnv.SANDBOX_SLOT).toBe("AGENT");
    expect(childEnv.SANDBOX_PUBLIC_URL).toBe(
      dedicated ? `https://${prepared.runId}.runs.test` : undefined,
    );
    expect(childEnv.SANDBOX_ID).toBe(prepared.sandboxId);
    expect(childEnv.SANDBOX_RUN_ID).toBe(prepared.runId);
    expect(Buffer.from(sandboxKey, "base64url").length).toBe(32);
    expect((await readFile(key, "utf8")).trim() === sandboxKey).toBe(true);
    expect(await slot.launcher.remaining()).toBeGreaterThan(0);
  },
);

test("a child that cannot start fails its run and leaves no run folder", async ({
  live,
  prepared,
}) => {
  const slot = await runnerSlot(live);
  const folder = join(slot.runsFolder, prepared.runId);

  const runner = await slot.start({
    launcher: {
      ...slot.launcher,
      start: () => {
        throw new Error("spawn refused");
      },
    },
  });

  await waitForRun(live, prepared.runId, "FAILED");
  await runner.retired;
  expect(await exists(folder)).toBe(false);
});

test("forwards the shell asset bytes and the unselected package's 404 through ingress", async ({
  prepared,
  live,
}) => {
  const slot = await runnerSlot(live);
  const web = join(slot.slotFolder, "web");
  await mkdir(web);
  const asset = Buffer.from("export const company = 'Demo';\n");
  await writeFile(
    join(web, "index.html"),
    "<title>Broccoli</title><script src='/app.js'></script>",
  );
  await writeFile(join(web, "app.js"), asset);
  await slot.start({ childCommandEnv: { ...slot.childCommandEnv, WEB_DIR: web } });
  await waitForRun(live, prepared.runId, "READY");
  expect(await ingressResponse(slot.ingress, "/app.js")).toEqual({ status: 200, body: asset });
  const path = `/module-packages/${"a".repeat(64)}/web/app.js`;
  const direct = await fetch(`http://127.0.0.1:${slot.childPort}${path}`);
  expect(direct.status).toBe(404);
  expect(await ingressResponse(slot.ingress, path)).toEqual({
    status: 404,
    body: Buffer.from(await direct.arrayBuffer()),
  });
});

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

  const response = await ingressResponse(slot.ingress, "/readyz");

  expect(response.status).toBe(200);
});

test("ending a run closes open ingress and retires the runner without signalling its child or touching its folder", async ({
  prepared,
  live,
}) => {
  const slot = await runnerSlot(live);
  const folder = join(slot.runsFolder, prepared.runId);
  let claims = 0;
  const control: ControlTransport = {
    ...slot.control,
    send: (request) => {
      if (request.path === "/v1/claim") claims++;
      return slot.control.send(request);
    },
  };
  const runner = await slot.start({ control });
  await waitForRun(live, prepared.runId, "READY");
  const socket = connect(slot.ingress);
  onTestFinished(() => {
    socket.destroy();
  });
  await once(socket, "connect");
  const closed = once(socket, "close");
  socket.write("GET /readyz HTTP/1.1\r\nHost: localhost\r\n\r\n");
  const [data] = (await once(socket, "data")) as [Buffer];
  expect(String(data)).toContain("200 OK");
  // Keep a request open while the next heartbeat observes the end.
  socket.write("GET /readyz HTTP/1.1\r\nHost: localhost\r\n");
  const before = claims;
  await live.end(prepared.runId);
  await Promise.all([closed, runner.retired]);
  expect(claims).toBe(before);
  expect(await slot.launcher.remaining()).toBe(1);
  expect(await exists(folder)).toBe(true);
});

test("stopping the runner retires it and leaves the run folder to the container", async ({
  prepared,
  live,
}) => {
  const slot = await runnerSlot(live);
  const runner = await slot.start();
  await waitForRun(live, prepared.runId, "READY");
  await runner.stop();
  await runner.retired;
  expect(await exists(join(slot.runsFolder, prepared.runId))).toBe(true);
});

test("a replacement runner removes the abandoned run folder before reclaiming the run", async ({
  prepared,
  live,
  orm,
}) => {
  const slot = await runnerSlot(live),
    abandon = new AbortController();
  const folder = join(slot.runsFolder, prepared.runId);
  let previous = "";
  await slot.start(
    {
      control: {
        ...slot.control,
        send: async (request) => {
          const response = await slot.control.send(request);
          if (request.path === "/v1/claim")
            previous = (response.body as { run: ClaimedRun | null }).run?.credential ?? previous;
          return response;
        },
      },
    },
    abandon.signal,
  );
  await waitForRun(live, prepared.runId, "READY");
  const before = await orm.select({ preparedAt: sandboxes.preparedAt }).from(sandboxes);
  await writeFile(join(folder, "previous-run"), "before restart");
  abandon.abort();
  expect(await exists(folder)).toBe(true);
  // The container would end the old child when its runner exits.
  await slot.launcher.killAll();
  await expect.poll(() => slot.launcher.remaining()).toBe(0);
  const foldersAtClaim: boolean[] = [];
  let ready = false;
  await slot.start({
    control: {
      ...slot.control,
      send: async (request) => {
        if (request.path === "/v1/claim") foldersAtClaim.push(await exists(folder));
        const response = await slot.control.send(request);
        if (
          request.path === "/v1/run/state" &&
          (request.body as { state: string }).state === "READY" &&
          response.status === 200
        )
          ready = true;
        return response;
      },
    },
  });
  await expect.poll(() => ready, { timeout: 30_000 }).toBe(true);
  expect(foldersAtClaim[0]).toBe(false);
  expect(await exists(join(folder, "previous-run"))).toBe(false);
  expect(previous.length).toBeGreaterThan(0);
  expect(await slot.control.send({ method: "GET", path: "/v1/run", credential: previous })).toEqual(
    { status: 401, body: {} },
  );
  expect(await orm.select({ preparedAt: sandboxes.preparedAt }).from(sandboxes)).toEqual(before);
  expect(await slot.launcher.remaining()).toBeGreaterThan(0);
}, 90_000);

test("a live outage keeps the child running and resumes its heartbeat with the same credential", async ({
  prepared,
  live,
  orm,
}) => {
  const slot = await runnerSlot(live);
  let failures = 0,
    heartbeats = 0;
  const control: ControlTransport = {
    ...slot.control,
    send: async (request) => {
      try {
        const response = await slot.control.send(request);
        if (request.path === "/v1/run" && response.status === 200) heartbeats++;
        return response;
      } catch (error) {
        if (request.path === "/v1/run") failures++;
        throw error;
      }
    },
  };
  const children: number[] = [];
  await slot.start({
    control,
    launcher: {
      ...slot.launcher,
      start: (env, cwd) => {
        const child = slot.launcher.start(env, cwd);
        children.push(child.pid);
        return child;
      },
    },
  });
  await waitForRun(live, prepared.runId, "READY");
  const hashes = () => orm.select({ hash: sandboxRuns.credentialHash }).from(sandboxRuns);
  const [before] = await hashes();
  await slot.channel.close();
  await expect.poll(() => failures, { timeout: 15_000 }).toBeGreaterThan(0);
  expect(children).toHaveLength(1);
  expect(process.kill(children[0]!, 0)).toBe(true);
  expect(await readRunnerHealth(slot.statusFile, new Date(Date.now() + 16_000))).toBe("STALE");
  const count = heartbeats;
  await slot.channel.restart();
  await expect.poll(() => heartbeats, { timeout: 15_000 }).toBeGreaterThan(count);
  expect(children).toHaveLength(1);
  expect(process.kill(children[0]!, 0)).toBe(true);
  expect((await hashes())[0]!.hash === before!.hash).toBe(true);
  expect(await readRunnerHealth(slot.statusFile, new Date())).toBe("HEALTHY");
}, 90_000);

async function exists(path: string) {
  return access(path).then(
    () => true,
    (err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return false;
      throw err;
    },
  );
}
async function ingressResponse(socketPath: string, path: string) {
  const response = await new Promise<import("node:http").IncomingMessage>((resolve, reject) =>
    get({ socketPath, path }, resolve).once("error", reject),
  );
  return { status: response.statusCode, body: await buffer(response) };
}
