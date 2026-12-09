import { randomUUID } from "node:crypto";
import { vi } from "vitest";
import { z } from "zod";
import { ormOf, sql, type Orm, type Transact, type Tx } from "@getbroccoli/sdk/db";

import {
  buildApproval,
  buildApprovalDependencies,
  testedBuild as build,
  expect,
  lockWait,
  OWNER,
  test,
} from "#test/support";
import { type ModuleBuild, moduleBuildsRepository } from "../db";
import { buildDigest } from "../domain";
import { createBuildApprovals } from "./buildApprovals";

const { releaseIdentity: image, packages } = build;
const historical = { ...build, releaseIdentity: "sha256:" + "2".repeat(64) };
const expandedBuild = { ...build, packages: [...packages, "sha256:" + "c".repeat(64)] };
const now = new Date("2026-12-07T12:00:00Z");
const available = { refusal: () => Promise.resolve(null), readBackup: () => Promise.resolve(null) };
const stale = {
  code: "CONFLICT",
  message: "Live’s build has changed. Run and approve the build again.",
};
const corruptApproval =
  "This approval doesn’t match the build it records. Run a new sandbox test and approve that build.";
const needsRecovery = "Live’s last activation needs recovery before releasing another build.";
const order = 2n ** 53n;

test.for([
  [
    "a different image with the same display version",
    { build: historical, baseBuildDigest: buildDigest({ ...build, packages: [] }) },
    stale.message,
  ],
  [
    "a target digest for the packages in a different order",
    { buildDigest: buildDigest({ ...build, packages: [...packages].reverse() }) },
    corruptApproval,
  ],
] as const)("rejects an approval with %s", async ([, fields, message], { orm, transact }) => {
  const approval = await seedApproval(orm, fields);

  await expect(
    releaseService(orm, transact).releaseBuild(OWNER, { approvedBuildId: approval.id }),
  ).rejects.toMatchObject({ code: "CONFLICT", message });
  expect(await stored(orm, approval)).toEqual(approval);
});

test("preserves an approval whose stored build is JSON null", async ({ orm, transact }) => {
  const approval = await seedApproval(orm);
  await orm.execute(sql`update module_builds set build = 'null'::jsonb where id = ${approval.id}`);

  await expect(
    releaseService(orm, transact).releaseBuild(OWNER, { approvedBuildId: approval.id }),
  ).rejects.toMatchObject({ code: "CONFLICT", message: corruptApproval });
  expect(await stored(orm, approval)).toEqual({ ...approval, build: null });
});

test("requires recovery when the highest confirmed predecessor has a corrupt digest", async ({
  orm,
  transact,
}) => {
  const latest = await seedApproval(orm, {
    ...storedAttempt("RELEASED", order),
    build: historical,
    buildDigest: buildDigest(build),
  });
  const selection = await seedApproval(orm, {
    build: expandedBuild,
    baseReleasedBuildId: latest.id,
    baseBuildDigest: buildDigest(build),
  });

  await expect(
    releaseService(orm, transact).releaseBuild(OWNER, { approvedBuildId: selection.id }),
  ).rejects.toMatchObject({ code: "CONFLICT", message: needsRecovery });
  expect(await stored(orm, selection)).toEqual(selection);
  expect(await stored(orm, latest)).toEqual(latest);
});

test.for(["current", "same digest, earlier predecessor", "same predecessor, stale full digest"])(
  "checks the effective build against the highest confirmed predecessor (%s)",
  async (baseline, { orm, transact }) => {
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

    const request = releaseService(orm, transact).releaseBuild(OWNER, {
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
  async (phase, { orm, transact }) => {
    await seedApproval(orm, storedAttempt("RELEASED", order));
    const approval = await seedApproval(
      orm,
      storedAttempt(phase, phase === "RELEASE_REQUESTED" ? null : order + 1n),
    );
    const refusal = vi.fn(available.refusal);
    const approvals = createBuildApprovals({
      ...buildApprovalDependencies(orm, transact),
      releaseIdentity: image,
      releaseCapability: { transact, refusal, readBackup: () => Promise.resolve(null) },
    });

    await expect(approvals.releaseBuild(OWNER, { approvedBuildId: approval.id })).resolves.toEqual({
      attempt: approval,
      created: false,
    });
    expect(refusal).not.toHaveBeenCalled();
    expect(await stored(orm, approval)).toEqual(approval);
  },
);

test.for(["RELEASE_ACTIVATED", "RELEASE_FAILED", "RELEASED"] as const)(
  "blocks a new release when the highest activation is %s without confirmation",
  async (phase, { orm, transact }) => {
    const active = await seedApproval(orm, {
      ...storedAttempt(phase, order + 1n),
      releasedAt: null,
    });
    const confirmed = await seedApproval(orm, storedAttempt("RELEASED", order));
    const selection = await seedApproval(orm, {
      build: expandedBuild,
      baseReleasedBuildId: confirmed.id,
      baseBuildDigest: confirmed.buildDigest,
    });

    await expect(
      releaseService(orm, transact).releaseBuild(OWNER, { approvedBuildId: selection.id }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message:
        phase === "RELEASE_ACTIVATED"
          ? "Live’s last activation is awaiting confirmation."
          : needsRecovery,
    });
    expect(await stored(orm, selection)).toEqual(selection);
    expect(await stored(orm, active)).toEqual(active);
  },
);

test.for(["different sandboxes", "same approval", "same refused attempt"])(
  "serializes two release requests for %s",
  async (selection, { orm, transact }) => {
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
    const holding = releaseService(orm, lock.beforeCommit(transact));
    const winner = holding.releaseBuild(OWNER, { approvedBuildId: first.id });
    const [, contender] = await lock.during(winner, () =>
      releaseService(orm, transact).releaseBuild(OWNER, { approvedBuildId: second.id }),
    );

    const { attempt, created } = await winner;
    expect(created).toBe(true);
    expect(z.uuid().parse(attempt.releaseId)).not.toBe(first.releaseId);
    expect(attempt).toEqual({
      ...first,
      releaseId: attempt.releaseId,
      releaseRequestedBy: OWNER.user!.userId,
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

test("rechecks the committed baseline when a refused retry starts in repeatable read and waits on the release lock", async ({
  orm,
  transact,
}) => {
  const refused = await seedApproval(orm, storedAttempt("RELEASE_REFUSED"));
  const wait = lockWait(orm);
  const activation = wait.beforeCommit(transact)(async (tx) => {
    await moduleBuildsRepository(tx).lockReleases();
    return seedApproval(tx, storedAttempt("RELEASED", 1n));
  });
  const repeatableRead: Transact = (work) =>
    transact(async (tx) => {
      await ormOf(tx).execute(sql`set transaction isolation level repeatable read`);
      return work(tx);
    });

  const [committed, retry] = await wait.during(activation, () =>
    releaseService(orm, repeatableRead).releaseBuild(OWNER, { approvedBuildId: refused.id }),
  );
  expect(committed.status).toBe("fulfilled");
  expect(retry).toMatchObject({ status: "rejected", reason: stale });
  expect(await stored(orm, refused)).toEqual(refused);
});

test("reports a conflict when the pending index rejects the request", async ({ orm, transact }) => {
  const selection = await seedApproval(orm);
  const wait = lockWait(orm);
  const pending = wait.beforeCommit(transact)((tx) =>
    seedApproval(tx, storedAttempt("RELEASE_REQUESTED")),
  );

  const [winner, loser] = await wait.during(pending, () =>
    releaseService(orm, transact).releaseBuild(OWNER, { approvedBuildId: selection.id }),
  );
  expect(winner.status).toBe("fulfilled");
  expect(loser).toMatchObject({ status: "rejected", reason: { code: "CONFLICT" } });
  expect(await stored(orm, selection)).toEqual(selection);
});

test("preserves a refusal replaced during preflight", async ({ orm, transact }) => {
  const refused = await seedApproval(orm, storedAttempt("RELEASE_REFUSED"));
  const entered = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<null>();
  const approvals = createBuildApprovals({
    ...buildApprovalDependencies(orm, transact),
    releaseIdentity: image,
    releaseCapability: {
      transact,
      readBackup: () => Promise.resolve(null),
      refusal: () => {
        entered.resolve();
        return resume.promise;
      },
    },
  });

  const retry = approvals.releaseBuild(OWNER, { approvedBuildId: refused.id });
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

function releaseService(orm: Orm, transact: Transact) {
  return createBuildApprovals({
    ...buildApprovalDependencies(orm, transact),
    releaseIdentity: image,
    releaseCapability: { ...available, transact },
    clock: () => now,
  });
}

function seedApproval(db: Orm | Tx, fields: Partial<ModuleBuild> = {}) {
  return moduleBuildsRepository(db).approve({
    ...buildApproval(fields.build),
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
