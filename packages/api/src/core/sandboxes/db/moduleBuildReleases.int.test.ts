import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { isUniqueViolation, type Orm, ormOf, type Transact } from "@getbroccoli/sdk/db";

import { demoSandbox, expect, lockWait, OWNER, test } from "#test/support";
import { buildDigest } from "../domain";
import { moduleBuildsRepository } from "./moduleBuildsRepository";
import { moduleBuilds } from "./moduleBuildsTable";

type Release = Pick<typeof moduleBuilds.$inferInsert, "releaseId" | "activationOrder" | "phase">;

test("reads adjacent activation orders above the safe integer range without losing precision", async ({
  orm,
}) => {
  const orders = [2n ** 53n, 2n ** 53n + 1n];
  const builds = orders.map((order) => ({
    ...approval({ phase: "RELEASED", releaseId: randomUUID() }),
    activationOrder: sql`${order}::bigint`,
  }));
  await orm.insert(moduleBuilds).values(builds);

  const repository = moduleBuildsRepository(orm);
  const stored = await Promise.all(
    builds.map(({ testedInRun }) => repository.approvalForRun(testedInRun)),
  );
  expect(stored.map((row) => row?.activationOrder)).toEqual(orders);
});

test.for([
  [
    "release ID",
    { releaseId: "10000000-0000-4000-8000-000000000001" },
    "module_builds_release_id_unique",
  ],
  ["activation order", { activationOrder: 1n }, "module_builds_activation_order_unique"],
] as const)(
  "rejects a competing build with the same %s",
  async ([, identity, constraint], { orm, transact }) => {
    await expectConflict(
      orm,
      transact,
      { phase: "RELEASED", ...identity },
      { phase: "RELEASE_FAILED", ...identity },
      constraint,
    );
  },
);

test.for([
  ["RELEASE_REQUESTED", "RELEASE_REQUESTED"],
  ["RELEASE_REQUESTED", "RELEASE_ACTIVATED"],
  ["RELEASE_ACTIVATED", "RELEASE_REQUESTED"],
  ["RELEASE_ACTIVATED", "RELEASE_ACTIVATED"],
] as const)(
  "allows only one release in progress when %s competes with %s",
  async ([first, second], { orm, transact }) => {
    await expectConflict(
      orm,
      transact,
      { phase: first, releaseId: randomUUID() },
      { phase: second, releaseId: randomUUID() },
      "module_builds_one_release_in_progress",
    );
  },
);

test("allows inserting a requested build after an activated build is marked released", async ({
  orm,
}) => {
  const active = approval({ phase: "RELEASE_ACTIVATED", releaseId: randomUUID() });
  await orm
    .insert(moduleBuilds)
    .values([
      approval({}),
      approval({}),
      approval({ phase: "RELEASE_REFUSED" }),
      approval({ phase: "RELEASE_FAILED" }),
      approval({ phase: "RELEASED", releaseId: randomUUID(), activationOrder: 1n }),
      active,
    ]);
  await orm
    .update(moduleBuilds)
    .set({ phase: "RELEASED", activationOrder: 2n })
    .where(eq(moduleBuilds.id, active.id));

  const next = approval({ phase: "RELEASE_REQUESTED", releaseId: randomUUID() });
  const rows = await orm.insert(moduleBuilds).values(next).returning({ id: moduleBuilds.id });
  expect(rows).toEqual([{ id: next.id }]);
});

test("records a release request without accepting activation or completion fields", async ({
  orm,
  transact,
}) => {
  const repository = moduleBuildsRepository(orm);
  const approved = await repository.approve(approval({}));
  const request = {
    releaseId: randomUUID(),
    releaseRequestedBy: OWNER.user!.userId,
    releaseRequestedAt: new Date("2026-12-07T12:00:00Z"),
    activationOrder: 1n,
    releasedAt: new Date("2026-12-07T13:00:00Z"),
  };

  const attempt = await transact(async (tx) => {
    const releases = moduleBuildsRepository(tx);
    await releases.lockReleases();
    return releases.requestRelease(approved.id, null, request);
  });

  expect(attempt).toEqual({
    ...approved,
    ...request,
    phase: "RELEASE_REQUESTED",
    activationOrder: null,
    releasedAt: null,
  });
  expect(await repository.findApproval(approved.id)).toEqual(attempt);
});

test("preserves a replacement refusal when a request waiting on the row matches the prior release ID", async ({
  orm,
  transact,
}) => {
  const repository = moduleBuildsRepository(orm);
  const priorId = randomUUID();
  const refused = await repository.approve(
    approval({ phase: "RELEASE_REFUSED", releaseId: priorId }),
  );
  const replacementId = randomUUID();
  const wait = lockWait(orm);
  const holder = wait.beforeCommit(transact)((tx) =>
    ormOf(tx)
      .update(moduleBuilds)
      .set({ releaseId: replacementId })
      .where(eq(moduleBuilds.id, refused.id)),
  );

  const [replacement, retry] = await wait.during(holder, () =>
    transact(async (tx) => {
      const releases = moduleBuildsRepository(tx);
      await releases.lockReleases();
      return releases.requestRelease(refused.id, priorId, {
        releaseId: randomUUID(),
        releaseRequestedBy: OWNER.user!.userId,
        releaseRequestedAt: new Date("2026-12-07T12:00:00Z"),
      });
    }),
  );

  expect(replacement.status).toBe("fulfilled");
  expect(retry).toEqual({ status: "fulfilled", value: null });
  expect(await repository.findApproval(refused.id)).toEqual({
    ...refused,
    releaseId: replacementId,
  });
});

async function expectConflict(
  orm: Orm,
  transact: Transact,
  first: Release,
  second: Release,
  constraint: string,
) {
  const wait = lockWait(orm);
  const hold = wait.beforeCommit(transact);
  const holder = hold((tx) => ormOf(tx).insert(moduleBuilds).values(approval(first)));
  const [winner, contender] = await wait.during(holder, () =>
    orm.insert(moduleBuilds).values({
      ...approval(second, "sha256:" + "3".repeat(64)),
      sandboxName: "Second sandbox",
    }),
  );

  expect(winner.status).toBe("fulfilled");
  expect(
    contender.status === "rejected" && isUniqueViolation(contender.reason, constraint),
    constraint,
  ).toBe(true);
}

function approval(release: Release, packageDigest = "sha256:" + "2".repeat(64)) {
  const build = {
    release: "1.0",
    releaseIdentity: "sha256:" + "1".repeat(64),
    packages: [packageDigest],
  };
  return {
    id: randomUUID(),
    testedInRun: randomUUID(),
    build,
    buildDigest: buildDigest(build),
    baseBuildDigest: buildDigest({ ...build, packages: [] }),
    sandboxName: demoSandbox.name,
    startingData: demoSandbox.startingData,
    startedByAgent: true,
    approvedBy: OWNER.user!.userId,
    approvedAt: new Date("2026-01-02T00:00:00Z"),
    ...release,
  };
}
