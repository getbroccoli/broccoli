import { vi } from "vitest";
import {
  configuredCandidateAdmission,
  createSandboxService,
  demoSandbox,
  expect,
  migrationPackage,
  prepareClaimedPackageMigrations,
  sandboxTest as test,
  storedCandidate,
  SYSTEM,
  type SandboxLive,
} from "#test/support";

test("fresh preparation accepts the exact plan size and refuses an inherited Reset one byte over budget", async ({
  live,
}) => {
  const first = migrationPackage("acme.first");
  const second = migrationPackage("acme.second", "none");
  const plan = prepareClaimedPackageMigrations([first, second]);
  expect(plan).toHaveLength(2);
  const bytes = Buffer.byteLength(JSON.stringify(plan), "utf8");
  const storedFirst = await storedCandidate(live, first);
  const storedSecond = await storedCandidate(live, second);
  const service = serviceWithLimit(live, bytes);
  const { sandboxId, runId } = await service.start(live.agent, {
    ...demoSandbox,
    packageIds: [storedSecond.id, storedFirst.id],
  });
  await service.prepareRun(SYSTEM, runId);
  const status = () => service.status(live.agent, { sandboxId });
  expect((await status()).sandboxes[0]).toMatchObject({
    build: { packages: [{ digest: first.digest }, { digest: second.digest }] },
    run: { runId, state: "RELEASING" },
  });

  await service.stop(live.owner, { sandboxId });
  const limited = serviceWithLimit(live, bytes - 1);
  const reused = await limited.startStored(live.agent, { sandboxId });
  await limited.prepareRun(SYSTEM, reused.runId);
  expect((await status()).sandboxes[0]?.run).toMatchObject({
    runId: reused.runId,
    state: "RELEASING",
  });

  const reset = await limited.reset(live.agent, { sandboxId });
  const { databases, prepareLauncher } = live.dependencies;
  const drop = vi.spyOn(databases, "drop");
  const create = vi.spyOn(databases, "create");
  const login = vi.spyOn(databases, "allowLogin");
  const launch = vi.spyOn(prepareLauncher, "run");
  await limited.prepareRun(SYSTEM, reset.runId);

  const sandbox = (await status()).sandboxes[0];
  expect(sandbox).toMatchObject({
    build: { packages: [{ digest: first.digest }, { digest: second.digest }] },
    run: { runId: reset.runId, state: "FAILED", migrations: { releaseStep: "START_FAILED" } },
  });
  expect(sandbox?.run?.guidance).toMatch(/migration/i);
  expect(sandbox?.run?.guidance).toMatch(/smaller|fewer|reduce|shorten|split/i);
  expect(drop).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
  expect(login).not.toHaveBeenCalled();
  expect(launch).not.toHaveBeenCalled();
});

test.for(["no packages", "legacy package last"] as const)(
  "a fresh build with %s can prepare below the smallest encoded plan size",
  async (kind, { live }) => {
    const packageIds: string[] = [];
    if (kind === "legacy package last") {
      const first = await storedCandidate(live, migrationPackage("acme.first"));
      const last = await storedCandidate(live, migrationPackage("acme.last", "legacy"));
      packageIds.push(first.id, last.id);
    }
    const service = serviceWithLimit(live, 1);
    const { sandboxId, runId } = await service.start(live.agent, { ...demoSandbox, packageIds });
    await service.prepareRun(SYSTEM, runId);
    expect((await service.status(live.agent, { sandboxId })).sandboxes[0]?.run).toMatchObject({
      runId,
      state: "RELEASING",
      guidance: null,
    });
  },
);

function serviceWithLimit(live: SandboxLive, migrationPlanSizeLimit: number) {
  return createSandboxService({
    ...live.dependencies,
    releaseIdentity: "sha256:" + "1".repeat(64),
    migrationPlanSizeLimit,
    admission: configuredCandidateAdmission({
      mode: "self_hosted",
      publicUrl: "https://live.test",
      agentSandboxRunUrl: "https://*.pages.dev",
    }),
  });
}
