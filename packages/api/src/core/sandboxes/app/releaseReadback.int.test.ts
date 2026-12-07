import { randomUUID } from "node:crypto";
import { assert, vi } from "vitest";
import type { Orm } from "@broccoli/sdk/db";
import {
  actingAs,
  ADMIN,
  buildApproval,
  EMPLOYEE,
  expect,
  type SandboxLive,
  sandboxTest as test,
  OWNER,
  SETUP_HOLDER,
  signedIn,
  SYSTEM,
  testedBuild,
} from "#test/support";
import { type ModuleBuild, moduleBuildsRepository } from "../db";
import { buildDigest } from "../domain";
import { createBuildApprovals } from "./buildApprovals";

const testLiveImage = {
  release: testedBuild.release,
  releaseIdentity: testedBuild.releaseIdentity,
};
const digest = "sha256:" + "a".repeat(64);
const next = "sha256:" + "b".repeat(64);
const unavailable = "This installation cannot release builds.";

test("requires the owner's own session for release status, overview and the effective live build", async ({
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
    await expect(approvals.releaseAttempt(ctx, "invalid")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(approvals.releaseReadback(ctx)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(approvals.liveBuild(ctx)).rejects.toMatchObject({ code: "FORBIDDEN" });
  }
  const acting = actingAs(orm, { actor: live.owner, employeeId: randomUUID() });
  await expect(approvals.releaseAttempt(acting, "invalid")).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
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
    expect(overview.liveBuild).toEqual({ ...testLiveImage, packages: [digest] });
    await expect(approvals.releaseAttempt(live.owner, refused.id)).resolves.toEqual(refused);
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
    releaseCapability: { refusal },
  });
  await expect(
    approvals.releaseReadback(live.owner, { eligibility: false }),
  ).resolves.toMatchObject({
    confirmed: earlier,
    liveBuild: { ...testLiveImage, packages: [digest] },
  });
  const failed = await seedBuildApproval(orm, [next], {
    ...attempt(live, "2026-01-03"),
    phase: "RELEASE_FAILED",
    failure: "START_FAILED",
    activationOrder: 2n,
    baseReleasedBuildId: earlier.id,
    baseBuildDigest: earlier.buildDigest,
  });
  const unrequested = await seedBuildApproval(orm, [next]);

  await expect(approvals.releaseAttempt(live.owner, earlier.id)).resolves.toEqual(earlier);
  await expect(approvals.releaseAttempt(live.owner, failed.id)).resolves.toEqual(failed);
  await expect(approvals.releaseAttempt(live.owner, unrequested.id)).resolves.toBeNull();
  await expect(approvals.releaseAttempt(live.owner, randomUUID())).resolves.toBeNull();
  expect(refusal).not.toHaveBeenCalled();
});

test("shows the request committed during overview preflight and disables another eligible approval", async ({
  live,
  orm,
}) => {
  const selected = await seedBuildApproval(orm, [digest]);
  const other = await seedBuildApproval(orm, [next]);
  const deps = {
    ...live.dependencies,
    ...testLiveImage,
    clock: () => new Date("2026-01-03T10:00:00Z"),
  };
  const writer = createBuildApprovals({
    ...deps,
    releaseCapability: { refusal: () => Promise.resolve(null) },
  });
  expect((await writer.releaseReadback(live.owner)).canRequest(other)).toBe(true);
  const entered = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<null>();
  const reader = createBuildApprovals({
    ...deps,
    releaseCapability: {
      refusal: () => {
        entered.resolve();
        return resume.promise;
      },
    },
  });

  const overview = reader.releaseReadback(live.owner, { pages: [{ first: 2 }], eligibility: true });
  let requested;
  try {
    await Promise.race([
      entered.promise,
      overview.then(() => {
        throw new Error("Overview skipped preflight");
      }),
    ]);
    requested = await writer.releaseBuild(live.owner, { approvedBuildId: selected.id });
  } finally {
    resume.resolve(null);
  }

  expect(requested.created).toBe(true);
  const read = await overview;
  expect(read.attempt).toEqual(requested.attempt);
  const [page] = read.pages;
  assert(page && !(page instanceof Error));
  const approvals = page.edges.map(({ node }) => node);
  expect(approvals).toContainEqual(requested.attempt);
  expect(read.canRequest(requested.attempt)).toBe(false);
  expect(read.canRequest(other)).toBe(false);
});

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
    if (state === "recovery") {
      expect(read.attempt?.phase).toBe("RELEASE_FAILED");
      expect(read.liveBuild).toBeNull();
    } else {
      const expected = { ...testLiveImage, packages: [digest] };
      expect(read.liveBuild).toEqual(expected);
      await expect(approvals.liveBuild(live.owner)).resolves.toEqual(expected);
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

function seedBuildApproval(
  orm: Orm,
  packages: readonly string[],
  fields: Partial<ModuleBuild> = {},
) {
  const build = fields.build ?? { ...testLiveImage, packages };
  return moduleBuildsRepository(orm).approve({
    ...buildApproval(build),
    approvedAt: new Date("2026-01-01T10:00:00Z"),
    ...fields,
  });
}

function confirmedBuild() {
  return {
    phase: "RELEASED" as const,
    releaseId: randomUUID(),
    activationOrder: 1n,
    releaseRequestedAt: new Date("2026-01-02T10:00:00Z"),
    releaseRequestedBy: OWNER.user!.userId,
    releasedAt: new Date("2026-01-02T10:01:00Z"),
  };
}
