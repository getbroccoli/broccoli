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
import { controlSiteOf } from "../controlSite";
import { sandboxRuns } from "../db";
import { configuredSlotUrl, type SlotSites } from "../domain";

const sites = {
  AGENT: { fixedOrigin: "https://agent.example.com" },
  PEOPLE: { fixedOrigin: "https://people.example.com" },
};
const sitesApartFromLive = {
  AGENT: { fixedOrigin: "https://agent.sandboxes.example.org" },
  PEOPLE: { fixedOrigin: "https://people.sandboxes.example.org" },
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
      Promise.resolve(assigned).then((origin) => ({
        origin: configuredSlotUrl("AGENT", origin, sites),
        ownSite: false,
      })),
  });
  const claim = await control.claim(SYSTEM, "AGENT");
  expect(await control.reportRunState(SYSTEM, claim!.credential, { state: "READY" })).toBe(true);
  expect(await control.isSlotReady(SYSTEM, "AGENT")).toBe(true);

  assigned = sites.AGENT.fixedOrigin;
  expect(await control.isSlotReady(SYSTEM, "AGENT")).toBe(false);
  expect(await live.control.readRunState(SYSTEM, claim!.credential)).toEqual({ state: "READY" });
});

test.for([
  ["apart from", sitesApartFromLive, true],
  ["on", sites, false],
] as const)(
  "a claim on a fixed origin %s live's site is its own site: %s",
  async ([, slotSites, ownSite], { live }) => {
    const { runId } = await live.start();
    await live.prepare(runId);
    const control = createSlotControlService({
      ...live.dependencies,
      ...controlSiteOf("AGENT", slotSites.AGENT, {
        managedOrigin: () => Promise.resolve(liveOrigin),
        slotSites,
      }),
    });

    const claim = await control.claim(SYSTEM, "AGENT");

    expect(claim).toMatchObject({ origin: slotSites.AGENT.fixedOrigin, ownSite });
  },
);

test("a managed overview lists a stored upload", async ({ live }) => {
  const { id } = await storedCandidate(live);
  const assigned = () => Promise.resolve(liveOrigin);

  const { packages } = await managedService(live, assigned).overview(live.owner, assigned);

  expect(packages).toMatchObject([{ id }]);
});

test.for([
  ["AGENT", "agent"],
  ["PEOPLE", "people"],
] as const)(
  "refuses a managed %s candidate on live's site and then permits a demo",
  async ([slot, label], { live, orm }) => {
    const { id } = await storedCandidate(live);
    const service = managedService(live, () => Promise.resolve(liveOrigin));
    const caller = slot === "AGENT" ? live.agent : live.owner;

    await expect(
      service.start(caller, { ...demoSandbox, slot, packageIds: [id] }),
    ).rejects.toMatchObject({
      code: "UNAVAILABLE",
      message: `Candidate packages need the ${label} slot on a site apart from live's.`,
    });
    expect(await orm.select({ id: sandboxRuns.id }).from(sandboxRuns)).toEqual([]);
    expect((await service.start(caller, { ...demoSandbox, slot })).state).toBe("PREPARING");
  },
);

test.for(["AGENT", "PEOPLE"] as const)(
  "starts a managed %s candidate on a site apart from live's",
  async (slot, { live }) => {
    const { id } = await storedCandidate(live);
    const service = managedService(live, () => Promise.resolve(liveOrigin), sitesApartFromLive);
    const caller = slot === "AGENT" ? live.agent : live.owner;

    const run = await service.start(caller, { ...demoSandbox, slot, packageIds: [id] });

    expect(run.state).toBe("PREPARING");
  },
);

function managedService(
  live: SandboxLive,
  managedOrigin: () => Promise<string | null>,
  slotSites: SlotSites = sites,
) {
  const now = new Date("2026-01-15T10:00:00Z");
  return createSandboxService({
    ...live.dependencies,
    managedOrigin,
    slotSites,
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
