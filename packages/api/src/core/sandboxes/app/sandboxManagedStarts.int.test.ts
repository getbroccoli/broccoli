import { randomUUID } from "node:crypto";
import {
  configuredCandidateAdmission,
  demoSandbox,
  expect,
  sandboxTest as test,
  storedCandidate,
  SYSTEM,
  type SandboxLive,
} from "#test/support";

import { createSandboxService, createSlotControlService } from "../app";
import { sandboxRuns } from "../db";
import { configuredSlotUrl } from "../domain";

const sites = {
  AGENT: { fixedOrigin: "https://agent.example.com" },
  PEOPLE: { fixedOrigin: "https://people.example.com" },
};
const liveOrigin = "https://live.example.com";

test.for(["AGENT", "PEOPLE"] as const)(
  "refuses a new %s run when the assigned live origin equals its fixed origin",
  async (slot, { live, orm }) => {
    const service = managedService(live, () => Promise.resolve(sites[slot].fixedOrigin));
    const caller = slot === "AGENT" ? live.agent : live.owner;

    await expect(service.start(caller, { ...demoSandbox, slot })).rejects.toMatchObject({
      code: "UNAVAILABLE",
    });
    expect(await orm.select({ id: sandboxRuns.id }).from(sandboxRuns)).toEqual([]);
  },
);

test.for(["AGENT", "PEOPLE"] as const)(
  "refuses to restart a stored %s sandbox after its fixed origin becomes live",
  async (slot, { live, orm }) => {
    let assigned = liveOrigin;
    const service = managedService(live, () => Promise.resolve(assigned));
    const caller = slot === "AGENT" ? live.agent : live.owner;
    const first = await service.start(caller, { ...demoSandbox, slot });
    await service.stop(caller, { sandboxId: first.sandboxId });
    assigned = sites[slot].fixedOrigin;

    await expect(service.startStored(caller, { sandboxId: first.sandboxId })).rejects.toMatchObject(
      {
        code: "UNAVAILABLE",
      },
    );
    expect(await orm.select({ id: sandboxRuns.id }).from(sandboxRuns)).toEqual([
      { id: first.runId },
    ]);
  },
);

test("the owner can use the people slot when the agent slot shares live's origin", async ({
  live,
}) => {
  const assigned = () => Promise.resolve(sites.AGENT.fixedOrigin);
  const service = managedService(live, assigned);
  const run = await service.start(live.owner, { ...demoSandbox, slot: "PEOPLE" });
  expect(run.state).toBe("PREPARING");

  const { slots } = await service.overview(live.owner, assigned);
  expect(slots).toMatchObject([
    { slot: "AGENT", readout: "SLOT_NOT_SET_UP" },
    { slot: "PEOPLE", url: sites.PEOPLE.fixedOrigin, readout: "SLOT_BUSY" },
  ]);
});

test("removing the agent slot prevents an update from replacing its live run", async ({
  live,
  orm,
}) => {
  const { sandboxId } = await live.start();
  const before = await orm.select().from(sandboxRuns);
  const service = createSandboxService({
    ...live.dependencies,
    managedOrigin: () => Promise.resolve(liveOrigin),
    slotSites: { PEOPLE: sites.PEOPLE },
    runners: { composed: ["PEOPLE"], lastContactAt: () => null },
  });

  await expect(service.update(live.agent, { sandboxId, packageIds: [] })).rejects.toMatchObject({
    code: "UNAVAILABLE",
  });
  expect(await orm.select().from(sandboxRuns)).toEqual(before);
});

test("a fixed-origin conflict closes ingress eligibility without changing the ready run", async ({
  live,
}) => {
  const { runId } = await live.start();
  await live.prepare(runId);
  let assigned = liveOrigin;
  const control = createSlotControlService({
    ...live.dependencies,
    fixedOrigin: () =>
      Promise.resolve(assigned).then((origin) => configuredSlotUrl("AGENT", origin, sites)),
  });
  const claim = await control.claim(SYSTEM, "AGENT");
  expect(await control.reportRunState(SYSTEM, claim!.credential, { state: "READY" })).toBe(true);
  expect(await control.isSlotReady(SYSTEM, "AGENT")).toBe(true);

  assigned = sites.AGENT.fixedOrigin;
  expect(await control.isSlotReady(SYSTEM, "AGENT")).toBe(false);
  expect(await live.control.readRunState(SYSTEM, claim!.credential)).toEqual({ state: "READY" });
});

test("a managed overview offers no packages even when an upload is stored", async ({ live }) => {
  await storedCandidate(live);
  const assigned = () => Promise.resolve(liveOrigin);

  expect((await managedService(live, assigned).overview(live.owner, assigned)).packages).toEqual(
    [],
  );
});

test.for(["AGENT", "PEOPLE"] as const)(
  "permits a managed %s demo after refusing both stored and unknown package IDs",
  async (slot, { live }) => {
    const { id } = await storedCandidate(live);
    const service = managedService(live, () => Promise.resolve(liveOrigin));
    const caller = slot === "AGENT" ? live.agent : live.owner;

    for (const packageId of [id, randomUUID()]) {
      await expect(
        service.start(caller, { ...demoSandbox, slot, packageIds: [packageId] }),
      ).rejects.toMatchObject({
        code: "UNAVAILABLE",
        message: "Candidate packages aren't available on managed instances yet.",
      });
    }
    expect((await service.start(caller, { ...demoSandbox, slot })).state).toBe("PREPARING");
  },
);

function managedService(live: SandboxLive, managedOrigin: () => Promise<string | null>) {
  const now = new Date("2026-01-15T10:00:00Z");
  return createSandboxService({
    ...live.dependencies,
    managedOrigin,
    slotSites: sites,
    admission: configuredCandidateAdmission({
      mode: "managed",
      instanceId: "test",
      accountsOrigin: "https://accounts.example.com",
      mailRelayUrl: "https://mail.example.com",
    }),
    clock: () => now,
    runners: { composed: ["AGENT", "PEOPLE"], lastContactAt: () => now },
  });
}
