import { readFileSync } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { get, type IncomingMessage } from "node:http";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import { sql } from "drizzle-orm";
import { onTestFinished } from "vitest";
import {
  dedicatedSandboxService,
  expect,
  prepareSandbox,
  preparedSandboxTest,
  sandboxTest,
  runnerSlot,
  startTestBroccoliServer,
  storeSandboxExample,
  waitForRun,
  waitForStartup,
  type SandboxLive,
} from "#test/support";

async function selectExample(live: SandboxLive, sandboxId: string) {
  const example = await storeSandboxExample(live);
  const { runId } = await dedicatedSandboxService(live).update(live.agent, {
    sandboxId,
    packageIds: [example.packageId],
  });
  await live.prepare(runId);
  return { ...example, runId };
}
const test = preparedSandboxTest.extend<{ example: Awaited<ReturnType<typeof selectExample>> }>({
  example: async ({ live, prepared }, use) => use(await selectExample(live, prepared.sandboxId)),
});

test("hand-over includes the verified private archive and the selection the child will load", async ({
  live,
  example,
}) => {
  const slot = await runnerSlot(live, true);
  const hex = example.entry.digest.slice("sha256:".length);
  let snapshot: unknown;
  await slot.start({
    launcher: {
      ...slot.launcher,
      handOver: async (folder) => {
        const archive = join(folder, "packages", hex + ".tgz");
        snapshot = {
          selection: JSON.parse(
            await readFile(join(folder, "packages", "selection.json"), "utf8"),
          ) as unknown,
          bytes: await readFile(archive),
          mode: (await stat(archive)).mode & 0o777,
        };
        await slot.launcher.handOver(folder);
      },
    },
  });
  await waitForRun(live, example.runId, "READY");
  expect(snapshot).toEqual({
    selection: [{ ...example.entry, fileId: hex }],
    bytes: example.bytes,
    mode: 0o600,
  });
});

preparedSandboxTest("the demo child's selection is empty at launch", async ({ live, prepared }) => {
  const slot = await runnerSlot(live);
  let selection: unknown;
  await slot.start({
    launcher: {
      ...slot.launcher,
      start: (env, cwd) => {
        selection = JSON.parse(
          readFileSync(join(cwd, "packages", "selection.json"), "utf8"),
        ) as unknown;
        return slot.launcher.start(env, cwd);
      },
    },
  });
  await waitForRun(live, prepared.runId, "READY");
  expect(selection).toEqual([]);
});

test.for(["changed bytes", "unavailable fetch"] as const)(
  "%s fails the run before the child starts",
  async (failure, { live, orm, example }) => {
    const slot = await runnerSlot(live, true);
    if (failure === "changed bytes") {
      await orm.execute(
        sql`update files set content = ${Buffer.from("changed stored bytes")} where id = ${example.fileId}`,
      );
    }
    let starts = 0;
    const runner = await slot.start({
      control: {
        ...slot.control,
        fetchBytes: async (request) => {
          if (failure === "changed bytes") return slot.control.fetchBytes(request);
          await slot.channel.close();
          try {
            return await slot.control.fetchBytes(request);
          } finally {
            await slot.channel.restart();
          }
        },
      },
      launcher: {
        ...slot.launcher,
        start: (env, cwd) => {
          starts++;
          return slot.launcher.start(env, cwd);
        },
      },
    });
    await waitForRun(live, example.runId, "FAILED");
    await runner.retired;
    expect(starts).toBe(0);
    expect(await live.service.status(live.owner, {})).toMatchObject({
      sandboxes: [{ run: { runId: example.runId, migrations: { releaseStep: "START_FAILED" } } }],
    });
    await expect(stat(join(slot.runsFolder, example.runId))).rejects.toMatchObject({
      code: "ENOENT",
    });
  },
);

sandboxTest.for(["DEMO_DATA", "LIVE_SETTINGS_WITH_DEMO_PEOPLE"] as const)(
  "the %s run site serves Example's page and asset while live serves neither",
  async (startingData, { databaseUrl, live }) => {
    const { sandboxId } = await prepareSandbox(live, "AGENT", startingData);
    const example = await selectExample(live, sandboxId);
    const slot = await runnerSlot(live, true);
    const webDir = join(slot.slotFolder, "web");
    await mkdir(webDir);
    await writeFile(join(webDir, "index.html"), "<html><head></head><body></body></html>");
    const server = await startTestBroccoliServer(databaseUrl, { webDir });
    onTestFinished(() => server.stop());
    expect(await waitForStartup(server)).toEqual({ httpStatus: 200, status: "ready" });
    await slot.start({ childCommandEnv: { ...slot.childCommandEnv, WEB_DIR: webDir } });
    await waitForRun(live, example.runId, "READY");
    const asset =
      "/module-packages/" + example.entry.digest.slice("sha256:".length) + "/web/index.js";
    const request = async (path: string) => {
      const response = await new Promise<IncomingMessage>((resolve, reject) =>
        get(
          { socketPath: slot.ingress, path, headers: { host: example.runId + ".runs.test" } },
          resolve,
        ).once("error", reject),
      );
      return { status: response.statusCode, body: await buffer(response) };
    };
    await expect.poll(async () => (await request("/example")).status).toBe(200);
    const page = await request("/example");
    expect(page.body.toString()).toContain("acme.example");
    expect(page.body.toString()).toContain(asset);
    expect(await request(asset)).toEqual({
      status: 200,
      body: execFileSync("tar", ["-xOzf", "-", "web/index.js"], { input: example.bytes }),
    });
    expect(await (await fetch(server.url + "/example")).text()).not.toContain("acme.example");
    expect((await fetch(server.url + asset)).status).toBe(404);
  },
);
