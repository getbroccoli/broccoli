import { demoSandbox, expect, sandboxTest as test, SYSTEM, type SandboxLive } from "#test/support";

import { createSandboxService } from "../app";

const origin = () => Promise.resolve("https://live.example.com");
const startedAt = new Date("2026-01-15T10:00:00Z");
const openedAt = new Date("2026-01-15T10:05:00Z");
const sites = {
  PEOPLE: { fixedOrigin: "https://people.example.com" },
  AGENT: { fixedOrigin: "https://agent.example.com" },
};

test.for(["PEOPLE", "AGENT"] as const)(
  "opening the ready managed %s run advances its last use",
  async (slot, { live }) => {
    let now = startedAt;
    const service = managedService(live, () => now);
    const caller = slot === "PEOPLE" ? live.owner : live.agent;
    const { sandboxId, runId } = await service.start(caller, { ...demoSandbox, slot });
    await ready(live, runId, slot);
    expect((await service.read(live.owner, sandboxId)).lastUsedAt).toEqual(startedAt);

    now = openedAt;
    const { url } = await service.openTicket(caller, { sandboxId }, origin);
    expect(new URL(url).origin).toBe(sites[slot].fixedOrigin);
    expect((await service.read(live.owner, sandboxId)).lastUsedAt).toEqual(openedAt);
  },
);

test.for(["PREPARING", "ENDED"] as const)(
  "a refused owner Open leaves the last use of a managed %s run unchanged",
  async (state, { live }) => {
    let now = startedAt;
    const service = managedService(live, () => now);
    const { sandboxId } = await service.start(live.owner, { ...demoSandbox, slot: "PEOPLE" });
    if (state === "ENDED") await service.stop(live.owner, { sandboxId });
    const before = (await service.read(live.owner, sandboxId)).lastUsedAt;

    now = openedAt;
    await expect(service.openTicket(live.owner, { sandboxId }, origin)).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect((await service.read(live.owner, sandboxId)).lastUsedAt).toEqual(before);
  },
);

test("an Open awaiting the live origin cannot renew a replacement run", async ({ live }) => {
  let now = startedAt;
  const service = managedService(live, () => now);
  const { sandboxId, runId } = await service.start(live.owner, { ...demoSandbox, slot: "PEOPLE" });
  await ready(live, runId, "PEOPLE");
  const resolving = Promise.withResolvers<void>();
  const resolved = Promise.withResolvers<string>();
  const opening = service.openTicket(live.owner, { sandboxId }, () => {
    resolving.resolve();
    return resolved.promise;
  });
  try {
    await resolving.promise;
    await service.stop(live.owner, { sandboxId });
    const replacement = await service.startStored(live.owner, { sandboxId });
    await ready(live, replacement.runId, "PEOPLE");
    const before = (await service.read(live.owner, sandboxId)).lastUsedAt;

    now = openedAt;
    resolved.resolve(await origin());
    await expect(opening).rejects.toThrow();
    expect(await service.read(live.owner, sandboxId)).toMatchObject({
      run: { id: replacement.runId, state: "READY" },
      lastUsedAt: before,
    });
  } finally {
    resolved.resolve(await origin());
    await opening.catch(() => {});
  }
});

function managedService(live: SandboxLive, clock: () => Date) {
  return createSandboxService({
    ...live.dependencies,
    managedOrigin: origin,
    slotSites: sites,
    clock,
  });
}

async function ready(live: SandboxLive, runId: string, slot: keyof typeof sites) {
  await live.prepare(runId);
  const claim = await live.control.claim(SYSTEM, slot);
  expect(claim?.id).toBe(runId);
  expect(await live.control.reportRunState(SYSTEM, claim!.credential, { state: "READY" })).toBe(
    true,
  );
}
