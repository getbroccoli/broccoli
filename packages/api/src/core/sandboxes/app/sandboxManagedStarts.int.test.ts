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
import { configuredSlotUrl, type SlotSites } from "../domain";

const sites = {
  AGENT: { fixedOrigin: "https://agent.example.com" },
};
const sitesApartFromLive = {
  AGENT: { fixedOrigin: "https://agent.sandboxes.example.org" },
};
const liveOrigin = "https://live.example.com";

test("refuses a new agent run when the assigned live origin equals its fixed origin", async ({
  live,
  orm,
}) => {
  const service = managedService(live, () => Promise.resolve(sites.AGENT.fixedOrigin));

  await expect(service.start(live.agent, demoSandbox)).rejects.toMatchObject({
    code: "UNAVAILABLE",
  });
  expect(await orm.select({ id: sandboxRuns.id }).from(sandboxRuns)).toEqual([]);
});

test.for([
  ["on live's fixed origin", sites.AGENT.fixedOrigin],
  ["before live has its origin", null],
] as const)("refuses an upload %s, as a start would be", async ([, origin], { live }) => {
  const service = managedService(live, () => Promise.resolve(origin));
  const refusal = await service.start(live.agent, demoSandbox).catch((error: unknown) => error);

  await expect(service.requireUploadsAdmitted()).rejects.toEqual(refusal);
});

test("refuses to restart a stored agent sandbox after its fixed origin becomes live", async ({
  live,
  orm,
}) => {
  let assigned = liveOrigin;
  const service = managedService(live, () => Promise.resolve(assigned));
  const first = await service.start(live.agent, demoSandbox);
  await service.stop(live.agent, { sandboxId: first.sandboxId });
  assigned = sites.AGENT.fixedOrigin;

  await expect(
    service.startStored(live.agent, { sandboxId: first.sandboxId }),
  ).rejects.toMatchObject({
    code: "UNAVAILABLE",
  });
  expect(await orm.select({ id: sandboxRuns.id }).from(sandboxRuns)).toEqual([{ id: first.runId }]);
});

test("an installation without the agent slot refuses an update of its live run", async ({
  live,
  orm,
}) => {
  const { sandboxId } = await live.start();
  const before = await orm.select().from(sandboxRuns);
  const service = createSandboxService({
    ...live.dependencies,
    managedOrigin: () => Promise.resolve(liveOrigin),
    slotSites: {},
    runners: { composed: [], lastContactAt: () => null },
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

test("refuses a managed agent candidate on live's site and then permits a demo", async ({
  live,
  orm,
}) => {
  const { id } = await storedCandidate(live);
  const service = managedService(live, () => Promise.resolve(liveOrigin));

  await expect(
    service.start(live.agent, { ...demoSandbox, packageIds: [id] }),
  ).rejects.toMatchObject({
    code: "UNAVAILABLE",
    message: "Candidate packages need the agent slot on a site apart from live's.",
  });
  expect(await orm.select({ id: sandboxRuns.id }).from(sandboxRuns)).toEqual([]);
  expect((await service.start(live.agent, demoSandbox)).state).toBe("PREPARING");
});

test("starts a managed agent candidate on a site apart from live's", async ({ live }) => {
  const { id } = await storedCandidate(live);
  const service = managedService(live, () => Promise.resolve(liveOrigin), sitesApartFromLive);

  const run = await service.start(live.agent, { ...demoSandbox, packageIds: [id] });

  expect(run.state).toBe("PREPARING");
});

test("refuses to reset a stored candidate once its slot shares live's site", async ({ live }) => {
  const { id } = await storedCandidate(live);
  const assigned = () => Promise.resolve(liveOrigin);
  const { sandboxId } = await managedService(live, assigned, sitesApartFromLive).start(live.agent, {
    ...demoSandbox,
    packageIds: [id],
  });

  await expect(
    managedService(live, assigned).reset(live.agent, { sandboxId }),
  ).rejects.toMatchObject({
    code: "UNAVAILABLE",
    message: "Candidate packages need the agent slot on a site apart from live's.",
  });
});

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
    runners: { composed: ["AGENT"], lastContactAt: () => now },
  });
}
