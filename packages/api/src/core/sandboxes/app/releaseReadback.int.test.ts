import { randomUUID } from "node:crypto";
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
  signedIn,
  SYSTEM,
  testLiveImage,
} from "#test/support";
import { moduleBuildsRepository } from "../db";
import { buildDigest } from "../domain";
import { createBuildApprovals } from "./buildApprovals";

const digest = "sha256:" + "a".repeat(64);
const next = "sha256:" + "b".repeat(64);
const unavailable = "This installation cannot release builds.";

test("requires the owner's own session for release readback and the effective live build", async ({
  live,
  orm,
}) => {
  const approvals = createBuildApprovals({ ...live.dependencies, ...testLiveImage });
  const reader = signedIn(orm, {
    profiles: ["OWNER"],
    employeeId: null,
    agentConnection: { id: randomUUID(), scopes: ["broccoli:read"] },
  });
  for (const ctx of [ADMIN, EMPLOYEE, SETUP_HOLDER, SYSTEM, live.agent, reader]) {
    await expect(approvals.releaseReadback(ctx)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(approvals.liveBuild(ctx)).rejects.toMatchObject({ code: "FORBIDDEN" });
  }
  const acting = actingAs(orm, { actor: live.owner, employeeId: randomUUID() });
  await expect(approvals.releaseReadback(acting)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
});

test.for(["pending", "latest"])(
  "finds the %s attempt independently of approval pagination",
  async (which, { live, orm }) => {
    const confirmed = await seedBuildApproval(orm, [digest], confirmedBuild());
    const requested = await seedBuildApproval(orm, [next], {
      ...attempt(live, "2026-01-03"),
      phase: which === "pending" ? "RELEASE_REQUESTED" : "RELEASE_REFUSED",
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
    expect(overview.canRequest(unrequested)).toBe(false);
    expect((await approvals.releaseReadback(live.owner, confirmed.id)).attempt).toEqual(confirmed);
    expect((await approvals.releaseReadback(live.owner, refused.id)).attempt).toEqual(refused);
    expect((await approvals.releaseReadback(live.owner, unrequested.id)).attempt).toBeNull();
  },
);

test.for(["available", "pending", "recovery"])(
  "matches release eligibility to the current approval and installation (%s)",
  async (state, { live, orm }) => {
    const historical = {
      ...testLiveImage,
      releaseIdentity: "sha256:" + "2".repeat(64),
      packages: [digest],
    };
    const confirmed = await seedBuildApproval(orm, [digest], {
      ...confirmedBuild(),
      build: historical,
    });
    const baseline = {
      baseReleasedBuildId: confirmed.id,
      baseBuildDigest: buildDigest({ ...testLiveImage, packages: [digest] }),
    };
    const fresh = await seedBuildApproval(orm, [next], baseline);
    const retry = await seedBuildApproval(orm, [next], {
      ...baseline,
      ...attempt(live, "2026-01-03"),
      phase: "RELEASE_REFUSED",
      failure: "BACKUP_FAILED",
    });
    const staleId = await seedBuildApproval(orm, [next], {
      ...baseline,
      baseReleasedBuildId: randomUUID(),
    });
    const staleDigest = await seedBuildApproval(orm, [next], {
      ...baseline,
      baseBuildDigest: confirmed.buildDigest,
    });
    const differentImage = await seedBuildApproval(orm, [digest], {
      ...baseline,
      build: historical,
    });
    const corrupt = await seedBuildApproval(orm, [next], { ...baseline, buildDigest: digest });
    if (state !== "available")
      await seedBuildApproval(orm, [next], {
        ...attempt(live, "2026-01-04"),
        phase: state === "pending" ? "RELEASE_REQUESTED" : "RELEASE_FAILED",
        activationOrder: state === "pending" ? null : 2n,
      });
    const approvals = createBuildApprovals({
      ...live.dependencies,
      ...testLiveImage,
      releaseCapability: { refusal: () => Promise.resolve(null) },
    });
    const rows = moduleBuildsRepository(orm);
    const before = await rows.approvals(20);

    const read = await approvals.releaseReadback(live.owner);
    if (state === "available") expect(read.refusal).toBeNull();
    expect(read.confirmed).toEqual(state === "recovery" ? null : confirmed);
    if (state === "recovery") expect(read.attempt?.phase).toBe("RELEASE_FAILED");
    else {
      await expect(approvals.liveBuild(live.owner)).resolves.toEqual({
        ...testLiveImage,
        packages: [digest],
      });
    }
    expect(read.canRequest(fresh)).toBe(state === "available");
    expect(read.canRequest(retry)).toBe(state === "available");
    for (const row of [confirmed, staleId, staleDigest, differentImage, corrupt])
      expect(read.canRequest(row)).toBe(false);
    expect(await rows.approvals(20)).toEqual(before);
  },
);

function attempt(live: SandboxLive, day: string) {
  return {
    releaseId: randomUUID(),
    releaseRequestedBy: live.owner.user!.userId,
    releaseRequestedAt: new Date(day + "T10:00:00Z"),
  };
}
