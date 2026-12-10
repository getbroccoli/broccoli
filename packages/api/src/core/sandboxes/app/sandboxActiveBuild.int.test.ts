import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  availableReleaseCapability,
  claimFreshPackageRun,
  configuredCandidateAdmission,
  confirmedBuild,
  demoSandbox,
  expect,
  lockWait,
  migrationPackage,
  type SandboxLive,
  sandboxTest as test,
  seedBuildApproval,
  storeExamplePackage,
  storedCandidate,
  SYSTEM,
  testLiveImage,
} from "#test/support";
import { sandboxRepository, sandboxRuns } from "../db";
import { buildDigest } from "../domain";
import { createBuildApprovals } from "./buildApprovals";
import { createSandboxService } from "./sandboxService";

test.for(["start", "update", "explicit restart"])(
  "%s overlays an agent's own candidate, retains other connections' active modules in module order and refuses another person's package",
  async (operation, { live, orm }) => {
    const { first, last, active, replacement } = await activePackages(live);
    const service = sandboxService(live);
    const input = { ...demoSandbox, packageIds: [replacement.id] };
    const inherited = { ...testLiveImage, packages: [first.digest, last.digest] };
    const baseline = { baseReleasedBuildId: active.id, baseBuildDigest: buildDigest(inherited) };
    const runs = sandboxRepository(orm);
    const { bytes, digest, version } = migrationPackage("acme.foreign");
    const foreign = await storeExamplePackage(orm, live, {
      bytes,
      digest,
      version,
      submittedBy: randomUUID(),
    });
    await expect(
      service.start(live.agent, { ...demoSandbox, packageIds: [foreign.packageId] }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    let selected;
    if (operation === "start") selected = await service.start(live.agent, input);
    else {
      const initial = await service.start(live.agent, demoSandbox);
      expect(await runs.findRun(initial.runId)).toMatchObject({ ...baseline, build: inherited });
      if (operation === "update")
        selected = await service.update(live.agent, { ...initial, packageIds: [replacement.id] });
      else {
        await live.end(initial.runId);
        selected = await service.startStored(live.agent, {
          ...initial,
          packageIds: [replacement.id],
        });
      }
    }

    const build = { ...testLiveImage, packages: [replacement.digest, last.digest] };
    expect(await runs.findRun(selected.runId)).toMatchObject({
      ...baseline,
      build,
      buildDigest: buildDigest(build),
    });
    expect(await runs.find(selected.sandboxId)).toMatchObject({
      build,
      buildDigest: buildDigest(build),
    });
  },
);

test("checks slot admission when every selected package is inherited", async ({ live, orm }) => {
  const inherited = await storedCandidate(live);
  await seedBuildApproval(orm, [inherited.digest], confirmedBuild());
  const service = createSandboxService({ ...live.dependencies, ...testLiveImage });

  await expect(service.start(live.agent, demoSandbox)).rejects.toMatchObject({
    code: "UNAVAILABLE",
  });
  expect(await orm.select().from(sandboxRuns)).toEqual([]);
});

test.for(["stored restart", "reset"])(
  "%s preserves tested bytes and clears incomplete lineage",
  async (operation, { live, orm }) => {
    const service = sandboxService(live);
    const candidate = await storedCandidate(live, migrationPackage("acme.candidate", "none"));
    const old = await service.start(live.agent, { ...demoSandbox, packageIds: [candidate.id] });
    const active = await storedCandidate(live);
    const confirmed = await seedBuildApproval(orm, [active.digest], confirmedBuild());
    // Even a matching predecessor pair cannot vouch for a stored build missing an active module.
    await orm
      .update(sandboxRuns)
      .set({ baseReleasedBuildId: confirmed.id, baseBuildDigest: confirmed.buildDigest })
      .where(eq(sandboxRuns.id, old.runId));
    await live.end(old.runId);

    const next =
      operation === "stored restart"
        ? await service.startStored(live.agent, old)
        : await service.reset(live.agent, old);
    expect(await sandboxRepository(orm).findRun(next.runId)).toMatchObject({
      build: { ...testLiveImage, packages: [candidate.digest] },
      baseReleasedBuildId: null,
      baseBuildDigest: null,
    });
  },
);

test.for(["startStored", "reset"] as const)(
  "%s retains the tested selection and takes live's current baseline after live changes",
  async (operation, { live, orm }) => {
    const { active, replacement, last } = await activePackages(live);
    const service = sandboxService(live);
    const initial = await service.start(live.agent, {
      ...demoSandbox,
      packageIds: [replacement.id],
    });
    const retained = { ...testLiveImage, packages: [replacement.digest, last.digest] };
    await live.end(initial.runId);
    const current = await service[operation](live.agent, initial);
    expect(await sandboxRepository(orm).findRun(current.runId)).toMatchObject({
      build: retained,
      baseReleasedBuildId: active.id,
      baseBuildDigest: buildDigest({ ...testLiveImage, packages: active.build.packages }),
    });
    await live.end(current.runId);
    const newer = await seedBuildApproval(orm, active.build.packages, {
      ...confirmedBuild(2n),
      build: active.build,
    });

    const later = await service[operation](live.agent, initial);
    expect(await sandboxRepository(orm).findRun(later.runId)).toMatchObject({
      build: retained,
      baseReleasedBuildId: newer.id,
      baseBuildDigest: buildDigest({ ...testLiveImage, packages: active.build.packages }),
    });
  },
);

test("reset takes the baseline live committed under its sandbox lock", async ({
  live,
  orm,
  transact,
}) => {
  const { active } = await activePackages(live);
  const service = sandboxService(live);
  const initial = await service.start(live.agent, demoSandbox);
  const wait = lockWait(orm);
  const change = wait.beforeCommit(transact)(async (tx) => {
    await sandboxRepository(tx).lock(initial.sandboxId);
    return seedBuildApproval(tx, active.build.packages, {
      ...confirmedBuild(2n),
      build: active.build,
      baseReleasedBuildId: active.id,
      baseBuildDigest: active.buildDigest,
    });
  });

  const [committed, reset] = await wait.during(change, () => service.reset(live.agent, initial));
  if (committed.status === "rejected") throw committed.reason;
  if (reset.status === "rejected") throw reset.reason;
  expect(await sandboxRepository(orm).findRun(reset.value.runId)).toMatchObject({
    build: { ...testLiveImage, packages: active.build.packages },
    baseReleasedBuildId: committed.value.id,
    baseBuildDigest: buildDigest({ ...testLiveImage, packages: active.build.packages }),
  });
});

test.for([
  "current",
  "same bytes under a later predecessor",
  "different live image",
  "missing active module",
])(
  "uses the effective predecessor for approval and its review (%s)",
  async (lineage, { live, orm }) => {
    const previous = await storedCandidate(live, migrationPackage("acme.example", "none"));
    const oldBuild = {
      ...testLiveImage,
      releaseIdentity: "sha256:" + "2".repeat(64),
      packages: [previous.digest],
    };
    const active = await seedBuildApproval(orm, oldBuild.packages, {
      ...confirmedBuild(),
      build: oldBuild,
    });
    const effective = { ...testLiveImage, packages: oldBuild.packages };
    const { claim, service, control, receipt } = await claimFreshPackageRun(
      live,
      testLiveImage.releaseIdentity,
    );
    expect(await control.acknowledgeMigration(SYSTEM, claim.credential, receipt)).toBe(true);
    expect(
      await control.reportRunState(SYSTEM, claim.credential, {
        state: "READY",
        releaseIdentity: testLiveImage.releaseIdentity,
      }),
    ).toBe(true);
    if (lineage === "same bytes under a later predecessor") {
      await seedBuildApproval(orm, oldBuild.packages, { ...confirmedBuild(2n), build: oldBuild });
    }
    if (lineage === "missing active module") {
      const extra = await storedCandidate(live, migrationPackage("acme.extra", "none"));
      const latest = await seedBuildApproval(
        orm,
        [...effective.packages, extra.digest],
        confirmedBuild(2n),
      );
      await orm
        .update(sandboxRuns)
        .set({ baseReleasedBuildId: latest.id, baseBuildDigest: latest.buildDigest })
        .where(eq(sandboxRuns.id, claim.id));
    }
    const approvals = createBuildApprovals({
      ...live.dependencies,
      ...testLiveImage,
      releaseIdentity:
        lineage === "different live image"
          ? oldBuild.releaseIdentity
          : testLiveImage.releaseIdentity,
      releaseCapability: availableReleaseCapability(live.dependencies.transact),
    });
    const input = { sandboxId: claim.sandboxId, runId: claim.id, buildDigest: receipt.buildDigest };
    await live.dependencies.transact((tx) => service.requestReview(live.agent, tx, input));

    const publish = () => approvals.publishVersion(live.owner, input);
    if (lineage === "current") {
      expect(await approvals.liveBuild(live.owner)).toEqual(effective);
      const { attempt } = await publish();
      expect(attempt).toMatchObject({
        baseReleasedBuildId: active.id,
        baseBuildDigest: buildDigest(effective),
        build: claim.build,
      });
    } else {
      await expect(publish()).rejects.toMatchObject({ code: "CONFLICT" });
    }
  },
);

async function activePackages(live: SandboxLive) {
  const foreign = randomUUID();
  const last = await storedCandidate(live, migrationPackage("acme.last", "none"), foreign);
  const first = await storedCandidate(live, migrationPackage("acme.first", "none"), foreign);
  const build = {
    ...testLiveImage,
    releaseIdentity: "sha256:" + "2".repeat(64),
    packages: [first.digest, last.digest],
  };
  const active = await seedBuildApproval(live.dependencies.orm, build.packages, {
    ...confirmedBuild(),
    build,
  });
  const replacement = await storedCandidate(live, migrationPackage("acme.first"));
  return { first, last, active, replacement };
}

function sandboxService(live: SandboxLive) {
  return createSandboxService({
    ...live.dependencies,
    ...testLiveImage,
    admission: configuredCandidateAdmission({
      mode: "self_hosted",
      publicUrl: "https://live.test",
      agentSandboxRunUrl: "https://*.pages.dev",
    }),
  });
}
