import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ormOf, sql, type Orm, type Tx } from "@broccoli/sdk/db";

import {
  demoSandbox,
  expect,
  lockWait,
  OWNER,
  type SandboxLive,
  sandboxTest as test,
} from "#test/support";
import { type ModuleBuild, moduleBuildsRepository } from "../db";
import { buildDigest } from "../domain";
import { createBuildApprovals } from "./buildApprovals";

const image = "sha256:" + "1".repeat(64);
const packages = ["sha256:" + "b".repeat(64), "sha256:" + "a".repeat(64)];
const build = { release: "1.0", releaseIdentity: image, packages };
const historical = { ...build, releaseIdentity: "sha256:" + "2".repeat(64) };
const expandedBuild = { ...build, packages: [...packages, "sha256:" + "c".repeat(64)] };
const now = new Date("2026-12-07T12:00:00Z");
const available = { refusal: () => Promise.resolve(null) };
const unavailable = "This installation cannot release builds.";
const stale = {
  code: "CONFLICT",
  message: "Live’s build has changed. Run and approve the build again.",
};
const order = 2n ** 53n;

test.for([
  ["absent capability", image, undefined, unavailable],
  [
    "refusing capability",
    image,
    { refusal: () => Promise.resolve("Backup storage is full.") },
    "Backup storage is full.",
  ],
  ["missing image", undefined, available, unavailable],
] as const)(
  "preserves the approval with %s",
  async ([, releaseIdentity, releaseCapability, message], { live, orm }) => {
    const approval = await seedApproval(orm);
    const approvals = createBuildApprovals({
      ...live.dependencies,
      releaseIdentity,
      releaseCapability,
    });

    await expect(
      approvals.releaseBuild(live.owner, { approvedBuildId: approval.id }),
    ).rejects.toMatchObject({
      code: "UNAVAILABLE",
      message,
    });
    expect(await stored(orm, approval)).toEqual(approval);
  },
);

test.for([
  ["a different image with the same display version", { build: historical }],
  [
    "a target digest for the packages in a different order",
    { buildDigest: buildDigest({ ...build, packages: [...packages].reverse() }) },
  ],
] as const)("rejects an approval with %s", async ([, fields], { live, orm }) => {
  const approval = await seedApproval(orm, fields);

  await expect(
    releaseService(live).releaseBuild(live.owner, { approvedBuildId: approval.id }),
  ).rejects.toMatchObject(stale);
  expect(await stored(orm, approval)).toEqual(approval);
});

test.for(["current", "same digest, earlier predecessor", "same predecessor, stale full digest"])(
  "checks the effective build against the highest confirmed predecessor (%s)",
  async (baseline, { live, orm }) => {
    const earlier = await seedApproval(orm, {
      build: historical,
      ...storedAttempt("RELEASED", order),
    });
    const latest = await seedApproval(orm, {
      build: historical,
      ...storedAttempt("RELEASED", order + 1n),
      baseReleasedBuildId: earlier.id,
      baseBuildDigest: earlier.buildDigest,
    });
    const digest = buildDigest(build);
    const staleDigest = digest.slice(0, -1) + (digest.endsWith("0") ? "1" : "0");
    const selection = await seedApproval(orm, {
      build: expandedBuild,
      baseReleasedBuildId: baseline === "same digest, earlier predecessor" ? earlier.id : latest.id,
      baseBuildDigest: baseline === "same predecessor, stale full digest" ? staleDigest : digest,
    });

    const request = releaseService(live).releaseBuild(live.owner, {
      approvedBuildId: selection.id,
    });
    if (baseline === "current") {
      await expect(request).resolves.toMatchObject({
        created: true,
        attempt: { id: selection.id, phase: "RELEASE_REQUESTED" },
      });
    } else {
      await expect(request).rejects.toMatchObject(stale);
      expect(await stored(orm, selection)).toEqual(selection);
    }
    expect(await stored(orm, latest)).toEqual(latest);
  },
);

test.for(["RELEASE_REQUESTED", "RELEASE_ACTIVATED", "RELEASED", "RELEASE_FAILED"] as const)(
  "returns the durable %s attempt after its baseline moved without running preflight",
  async (phase, { live, orm }) => {
    await seedApproval(orm, storedAttempt("RELEASED", order));
    const approval = await seedApproval(
      orm,
      storedAttempt(phase, phase === "RELEASE_REQUESTED" ? null : order + 1n),
    );
    const approvals = createBuildApprovals({
      ...live.dependencies,
      releaseIdentity: image,
      releaseCapability: { refusal: () => Promise.reject(new Error("Unexpected preflight")) },
    });

    await expect(
      approvals.releaseBuild(live.owner, { approvedBuildId: approval.id }),
    ).resolves.toEqual({
      attempt: approval,
      created: false,
    });
    expect(await stored(orm, approval)).toEqual(approval);
  },
);

test.for(["RELEASE_ACTIVATED", "RELEASE_FAILED", "RELEASED"] as const)(
  "blocks new selections when the highest activation has phase %s without confirmed success",
  async (phase, { live, orm }) => {
    const active = await seedApproval(orm, {
      ...storedAttempt(phase, order + 1n),
      releasedAt: null,
    });
    const confirmed = await seedApproval(orm, storedAttempt("RELEASED", order));
    for (const predecessor of [active, confirmed]) {
      const selection = await seedApproval(orm, {
        build: expandedBuild,
        baseReleasedBuildId: predecessor.id,
        baseBuildDigest: predecessor.buildDigest,
      });
      await expect(
        releaseService(live).releaseBuild(live.owner, { approvedBuildId: selection.id }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      expect(await stored(orm, selection)).toEqual(selection);
    }
    expect(await stored(orm, active)).toEqual(active);
  },
);

test.for(["different sandboxes", "same approval", "same refused attempt"])(
  "serializes two release requests for %s",
  async (selection, { live, orm, transact }) => {
    const first = await seedApproval(
      orm,
      selection === "same refused attempt" ? storedAttempt("RELEASE_REFUSED") : {},
    );
    const second =
      selection === "different sandboxes"
        ? await seedApproval(orm, {
            sandboxName: "Payroll sandbox",
            build: expandedBuild,
          })
        : first;
    const lock = lockWait(orm);
    const holding = releaseService(live, lock.beforeCommit(transact));
    const winner = holding.releaseBuild(live.owner, { approvedBuildId: first.id });
    const [, contender] = await lock.during(winner, () =>
      releaseService(live).releaseBuild(live.owner, { approvedBuildId: second.id }),
    );

    const { attempt, created } = await winner;
    expect(created).toBe(true);
    expect(z.uuid().parse(attempt.releaseId)).not.toBe(first.releaseId);
    expect(attempt).toEqual({
      ...first,
      releaseId: attempt.releaseId,
      releaseRequestedBy: live.owner.user!.userId,
      releaseRequestedAt: now,
      phase: "RELEASE_REQUESTED",
      failure: null,
      activationOrder: null,
      releasedAt: null,
    });
    expect(await stored(orm, first)).toEqual(attempt);
    if (second.id === first.id) {
      expect(contender).toEqual({ status: "fulfilled", value: { attempt, created: false } });
    } else {
      expect(contender).toMatchObject({ status: "rejected", reason: { code: "CONFLICT" } });
      expect(await stored(orm, second)).toEqual(second);
    }
  },
);

test("rechecks the baseline committed while a refused retry waits on the installation release lock", async ({
  live,
  orm,
  transact,
}) => {
  const refused = await seedApproval(orm, storedAttempt("RELEASE_REFUSED"));
  const wait = lockWait(orm);
  const activation = wait.beforeCommit(transact)(async (tx) => {
    await ormOf(tx).execute(sql`select pg_advisory_xact_lock(${0x42524f}::int, ${0x52454c}::int)`);
    return seedApproval(tx, storedAttempt("RELEASED", 1n));
  });

  const [committed, retry] = await wait.during(activation, () =>
    releaseService(live).releaseBuild(live.owner, { approvedBuildId: refused.id }),
  );
  expect(committed.status).toBe("fulfilled");
  expect(retry).toMatchObject({ status: "rejected", reason: stale });
  expect(await stored(orm, refused)).toEqual(refused);
});

test("reports a conflict when the pending index rejects the request", async ({
  live,
  orm,
  transact,
}) => {
  const selection = await seedApproval(orm);
  const wait = lockWait(orm);
  const pending = wait.beforeCommit(transact)((tx) =>
    seedApproval(tx, storedAttempt("RELEASE_REQUESTED")),
  );

  const [winner, loser] = await wait.during(pending, () =>
    releaseService(live).releaseBuild(live.owner, { approvedBuildId: selection.id }),
  );
  expect(winner.status).toBe("fulfilled");
  expect(loser).toMatchObject({ status: "rejected", reason: { code: "CONFLICT" } });
  expect(await stored(orm, selection)).toEqual(selection);
});

test("preserves a refusal replaced during preflight", async ({ live, orm }) => {
  const refused = await seedApproval(orm, storedAttempt("RELEASE_REFUSED"));
  const entered = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<null>();
  const approvals = createBuildApprovals({
    ...live.dependencies,
    releaseIdentity: image,
    releaseCapability: {
      refusal: () => {
        entered.resolve();
        return resume.promise;
      },
    },
  });

  const retry = approvals.releaseBuild(live.owner, { approvedBuildId: refused.id });
  const newReleaseId = randomUUID();
  try {
    await Promise.race([
      entered.promise,
      retry.then(() => {
        throw new Error("Retry skipped preflight");
      }),
    ]);
    await orm.execute(sql`update module_builds set release_id = ${newReleaseId}
      where id = ${refused.id} and release_id = ${refused.releaseId}`);
  } finally {
    resume.resolve(null);
  }

  await expect(retry).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await stored(orm, refused)).toEqual({ ...refused, releaseId: newReleaseId });
});

function releaseService(live: SandboxLive, transact = live.dependencies.transact) {
  return createBuildApprovals({
    ...live.dependencies,
    releaseIdentity: image,
    releaseCapability: available,
    clock: () => now,
    transact,
  });
}

function seedApproval(db: Orm | Tx, fields: Partial<ModuleBuild> = {}) {
  return moduleBuildsRepository(db).approve({
    id: randomUUID(),
    testedInRun: randomUUID(),
    build,
    buildDigest: buildDigest(fields.build ?? build),
    baseBuildDigest: buildDigest({ ...build, packages: [] }),
    sandboxName: demoSandbox.name,
    startingData: demoSandbox.startingData,
    startedByAgent: true,
    approvedAt: new Date("2026-11-30T00:00:00Z"),
    approvedBy: OWNER.user!.userId,
    ...fields,
  });
}

function stored(orm: Orm, approval: ModuleBuild) {
  return moduleBuildsRepository(orm).approvalForRun(approval.testedInRun);
}

function storedAttempt(
  phase: NonNullable<ModuleBuild["phase"]>,
  activationOrder: bigint | null = null,
) {
  return {
    releaseId: randomUUID(),
    releaseRequestedBy: "previous-owner",
    releaseRequestedAt: new Date("2026-12-01T10:00:00Z"),
    phase,
    activationOrder,
    releasedAt: phase === "RELEASED" ? now : null,
    failure: phase === "RELEASE_REFUSED" || phase === "RELEASE_FAILED" ? "RELEASE_STOPPED" : null,
  };
}
