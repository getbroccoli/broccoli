import { randomUUID } from "node:crypto";
import { vi } from "vitest";
import {
  actingAs,
  ADMIN,
  confirmedBuild,
  EMPLOYEE,
  expect,
  type SandboxLive,
  sandboxTest as test,
  seedBuildApproval,
  SETUP_HOLDER,
  SYSTEM,
  testLiveImage,
} from "#test/support";
import { createBuildApprovals } from "./buildApprovals";

const digest = "sha256:" + "a".repeat(64);
const next = "sha256:" + "b".repeat(64);
const unavailable = "This installation cannot release builds.";

test("requires the owner's own identity for the release overview and the effective live build", async ({
  live,
  orm,
}) => {
  const approvals = createBuildApprovals({ ...live.dependencies, ...testLiveImage });
  for (const ctx of [ADMIN, EMPLOYEE, SETUP_HOLDER, SYSTEM]) {
    await expect(approvals.releaseReadback(ctx)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(approvals.liveBuild(ctx)).rejects.toMatchObject({ code: "FORBIDDEN" });
  }
  const acting = actingAs(orm, { actor: live.owner, employeeId: randomUUID() });
  await expect(approvals.releaseReadback(acting)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
});

test("an owner's agent reads the release overview the owner reads", async ({ live }) => {
  const approvals = createBuildApprovals({ ...live.dependencies, ...testLiveImage });

  expect(await approvals.releaseReadback(live.agent)).toMatchObject({ confirmed: null });
});

test.for(["pending", "latest"])(
  "finds the %s attempt independently of approval pagination",
  async (which, { live, orm }) => {
    const confirmed = await seedBuildApproval(orm, [digest], {
      ...confirmedBuild(),
      note: "Adds expense approvals",
    });
    const requested = await seedBuildApproval(orm, [next], {
      ...attempt(live, "2026-01-03"),
      phase: which === "pending" ? "RELEASE_REQUESTED" : "RELEASE_REFUSED",
      note: "Adds an approver",
    });
    const refused = await seedBuildApproval(orm, [next], {
      ...attempt(live, "2026-01-04"),
      phase: "RELEASE_REFUSED",
      failure: "BACKUP_FAILED",
    });
    const unrequested = await seedBuildApproval(orm, [next], {
      baseReleasedBuildId: confirmed.id,
      baseBuildDigest: confirmed.buildDigest,
      approvedAt: new Date("2026-01-05T00:00:00Z"),
    });
    const approvals = createBuildApprovals({ ...live.dependencies, ...testLiveImage });
    expect(
      (await approvals.approvals(live.owner, { first: 1 })).edges.map((edge) => edge.node),
    ).toEqual([unrequested]);

    const overview = await approvals.releaseReadback(live.owner);
    expect(overview).toMatchObject({
      confirmed,
      attempt: which === "pending" ? requested : refused,
      refusal: unavailable,
    });
    expect(overview.liveBuild).toEqual({ ...testLiveImage, packages: [digest] });
  },
);

test("reads live provenance and exact recovery status without checking release capability", async ({
  live,
  orm,
}) => {
  const earlier = await seedBuildApproval(orm, [digest], confirmedBuild());
  const refusal = vi.fn(() => Promise.reject(new Error("Unexpected release preflight")));
  const approvals = createBuildApprovals({
    ...live.dependencies,
    ...testLiveImage,
    releaseCapability: {
      refusal,
      transact: live.dependencies.transact,
      readBackup: () => Promise.resolve(null),
    },
  });
  await expect(
    approvals.releaseReadback(live.owner, { eligibility: false }),
  ).resolves.toMatchObject({
    confirmed: earlier,
    liveBuild: { ...testLiveImage, packages: [digest] },
  });
  await seedBuildApproval(orm, [next], {
    ...attempt(live, "2026-01-03"),
    phase: "RELEASE_FAILED",
    failure: "START_FAILED",
    activationOrder: 2n,
    baseReleasedBuildId: earlier.id,
    baseBuildDigest: earlier.buildDigest,
  });

  expect(refusal).not.toHaveBeenCalled();
});

function attempt(live: SandboxLive, day: string) {
  return {
    releaseId: randomUUID(),
    releaseRequestedBy: live.owner.user!.userId,
    releaseRequestedAt: new Date(day + "T10:00:00Z"),
  };
}
