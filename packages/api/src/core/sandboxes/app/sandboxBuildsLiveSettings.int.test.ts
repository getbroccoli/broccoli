import { readFileSync } from "node:fs";
import { beforeAll, vi } from "vitest";
import { eq } from "drizzle-orm";

import {
  configuredCandidateAdmission,
  demoSandbox,
  expect,
  sandboxTest as test,
  sandboxStateSnapshot,
  storeExamplePackage,
  SYSTEM,
} from "#test/support";
// eslint-disable-next-line boundaries/no-unknown-dependencies -- Use Example's test-only packager without a runtime dependency from the API to Example.
import { buildExampleVersion } from "../../../../../module-example/test/support/buildExampleVersion";
import { createSandboxService } from "../app";
import { sandboxes } from "../db";

const settingsMode = "LIVE_SETTINGS_WITH_DEMO_PEOPLE";
const builtInOnly = {
  code: "UNAVAILABLE",
  message: "Live settings with demo people require the built-in build.",
};
const dedicatedSites = configuredCandidateAdmission({
  mode: "self_hosted",
  publicUrl: "https://live.test",
  peopleSandboxRunUrl: "https://*.people.test",
  agentSandboxRunUrl: "https://*.runs.test",
});

let example: { bytes: Buffer; digest: string };
beforeAll(() => {
  using base = buildExampleVersion({ version: "0.1.0" });
  example = { bytes: readFileSync(base.path), digest: base.digest };
}, 60_000);

test.for(["PEOPLE", "AGENT"] as const)(
  "a dedicated %s slot refuses an uploaded build with live settings",
  async (slot, { live, orm }) => {
    const { packageId } = await storeExamplePackage(orm, live, { ...example, version: "0.1.0" });
    const service = createSandboxService({ ...live.dependencies, admission: dedicatedSites });
    const caller = slot === "PEOPLE" ? live.owner : live.agent;
    const before = await sandboxStateSnapshot(orm);
    await expect(
      service.start(caller, {
        ...demoSandbox,
        slot,
        startingData: settingsMode,
        packageIds: [packageId],
      }),
    ).rejects.toMatchObject(builtInOnly);
    expect(await sandboxStateSnapshot(orm)).toEqual(before);
  },
);

test.for(["explicit start", "inherited start", "update", "reset"] as const)(
  "a packaged %s leaves the stored live-settings sandbox and its queue unchanged",
  async (action, { live, orm }) => {
    const { packageId } = await storeExamplePackage(orm, live, { ...example, version: "0.1.0" });
    const service = createSandboxService({ ...live.dependencies, admission: dedicatedSites });
    const inherited = action === "inherited start" || action === "reset";
    const first = await service.start(
      live.agent,
      inherited
        ? { ...demoSandbox, packageIds: [packageId] }
        : { ...demoSandbox, startingData: settingsMode },
    );
    // Model a previously stored sandbox whose package was admitted before the restriction.
    if (inherited)
      await orm
        .update(sandboxes)
        .set({ startingData: settingsMode, preparedAt: new Date("2026-01-15T10:00:00Z") })
        .where(eq(sandboxes.id, first.sandboxId));
    if (action === "inherited start" || action === "explicit start")
      await service.stop(live.agent, first);
    const before = await sandboxStateSnapshot(orm);
    const input = { sandboxId: first.sandboxId, packageIds: [packageId] };
    const call = () => {
      if (action === "update") return service.update(live.agent, input);
      if (action === "reset") return service.reset(live.agent, first);
      return service.startStored(live.agent, inherited ? first : input);
    };
    await expect(call()).rejects.toMatchObject(builtInOnly);
    expect(await sandboxStateSnapshot(orm)).toEqual(before);
  },
);

test("a stale packaged live-settings run fails before allocation, export or launch", async ({
  live,
  orm,
}) => {
  const { packageId } = await storeExamplePackage(orm, live, { ...example, version: "0.1.0" });
  const databases = live.dependencies.databases;
  const allocate = vi.fn(databases.create.bind(databases));
  const exportLiveSettings = vi.fn(live.dependencies.exportLiveSettings);
  const run = vi.fn(() => Promise.resolve({ code: 0, signal: null }));
  const service = createSandboxService({
    ...live.dependencies,
    admission: dedicatedSites,
    databases: { ...databases, create: allocate },
    exportLiveSettings,
    prepareLauncher: { run },
  });
  const first = await service.start(live.agent, { ...demoSandbox, packageIds: [packageId] });
  await orm
    .update(sandboxes)
    .set({ startingData: settingsMode })
    .where(eq(sandboxes.id, first.sandboxId));
  await service.prepareRun(SYSTEM, first.runId);
  expect(allocate).not.toHaveBeenCalled();
  expect(exportLiveSettings).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
  expect((await service.read(live.agent, first.sandboxId)).run).toMatchObject({ state: "FAILED" });
  expect(await live.dependencies.databases.sizeBytes(first.sandboxId)).toBeNull();
  expect(await live.control.claim(SYSTEM, "AGENT")).toBeNull();
});
