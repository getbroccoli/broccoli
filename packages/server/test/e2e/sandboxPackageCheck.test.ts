// @module-tag slow
import { rm } from "node:fs/promises";
import { join } from "node:path";
import {
  dedicatedSandboxService,
  expect,
  preparedSandboxTest,
  runnerSlot,
  storeSandboxExample,
  waitForRun,
  type SandboxLive,
} from "#test/support";

async function selectExample(live: SandboxLive, sandboxId: string) {
  const example = await storeSandboxExample(live);
  const { runId } = await dedicatedSandboxService(live).update(live.agent, {
    sandboxId,
    packageIds: [example.packageId],
  });
  return { ...example, runId };
}
const test = preparedSandboxTest.extend<{ example: Awaited<ReturnType<typeof selectExample>> }>({
  example: async ({ live, prepared }, use) => use(await selectExample(live, prepared.sandboxId)),
});

const runState = async (live: SandboxLive, runId: string) =>
  (await live.service.readRun(live.owner, runId, () => Promise.resolve("http://localhost:8080")))
    .state;

test("a refused package ends the preparing run failed before preparation", async ({
  live,
  example,
}) => {
  const slot = await runnerSlot(live, true);
  const hex = example.entry.digest.slice("sha256:".length);
  const runner = await slot.start({
    launcher: {
      ...slot.launcher,
      handOver: async (folder) => {
        await rm(join(folder, "packages", hex + ".tgz"));
        await slot.launcher.handOver(folder);
      },
    },
  });
  await runner.retired;
  await waitForRun(live, example.runId, "FAILED");
  expect(await live.service.status(live.owner, {})).toMatchObject({
    sandboxes: [
      {
        run: {
          runId: example.runId,
          migrations: {
            releaseStep: "START_FAILED",
            refusedPackage: { moduleId: "acme.example", reason: "PACKAGE_FILE_MISSING" },
          },
        },
      },
    ],
  });
});

test("a checked package is served once prepared", async ({ live, example }) => {
  const checker = await (await runnerSlot(live, true)).start();
  await checker.retired;
  expect(await runState(live, example.runId)).toBe("PREPARING");
  await live.prepare(example.runId);
  await (await runnerSlot(live, true)).start();
  await waitForRun(live, example.runId, "READY");
});
