import {
  confirmedBuild,
  createLogger,
  expect,
  seedBuildApproval,
  test,
  testLiveImage,
} from "#test/support";
import { moduleBuildsRepository } from "../db";
import { readStartupLiveBuild } from "./liveBuildStartup";

const startup = { ...testLiveImage, logger: createLogger("silent") };
const packages = ["sha256:" + "b".repeat(64), "sha256:" + "a".repeat(64)];
const olderImage = "sha256:" + "2".repeat(64);
const order = 2n ** 53n;

test("loads the highest confirmed selection with today's image without rewriting its approval", async ({
  orm,
}) => {
  const historical = { ...testLiveImage, releaseIdentity: olderImage, packages };
  const latest = await seedBuildApproval(orm, packages, {
    ...confirmedBuild(order + 1n),
    build: historical,
  });
  await seedBuildApproval(orm, [], confirmedBuild(order));
  await seedBuildApproval(orm, [], {
    ...confirmedBuild(),
    activationOrder: null,
    releasedAt: null,
    phase: "RELEASE_REFUSED",
  });
  const rows = moduleBuildsRepository(orm);
  const before = await rows.approvals(10);

  await expect(readStartupLiveBuild({ orm, ...startup })).resolves.toEqual({
    ...testLiveImage,
    packages,
  });
  expect(await rows.approvals(10)).toEqual(before);
  expect(await rows.findApproval(latest.id)).toEqual(latest);
});

test.for([
  ["pending request", { phase: "RELEASE_REQUESTED", activationOrder: null, releasedAt: null }],
  ["unconfirmed activation", { phase: "RELEASE_ACTIVATED", releasedAt: null }],
  ["failed activation", { phase: "RELEASE_FAILED", releasedAt: null, failure: "START_FAILED" }],
  ["unknown phase", { phase: null }],
  ["missing release ID", { releaseId: null }],
  ["missing confirmation", { releasedAt: null }],
  ["invalid original image", { build: { ...testLiveImage, packages, releaseIdentity: "1.0" } }],
  ["invalid package digest", { build: { ...testLiveImage, packages: ["not-a-package-digest"] } }],
  ["wrong original digest", { buildDigest: packages[0]! }],
] as const)(
  "refuses startup on %s and preserves both the selection and its predecessor",
  async ([, fields], { orm }) => {
    await seedBuildApproval(orm, [], confirmedBuild(order));
    await seedBuildApproval(orm, packages, { ...confirmedBuild(order + 1n), ...fields });
    const rows = moduleBuildsRepository(orm);
    const before = await rows.approvals(10);

    await expect(readStartupLiveBuild({ orm, ...startup })).rejects.toThrow();
    expect(await rows.approvals(10)).toEqual(before);
  },
);

test("refuses a confirmed row with a nonpositive activation order", async ({ orm }) => {
  const row = await seedBuildApproval(orm, packages, confirmedBuild(0n));
  await expect(readStartupLiveBuild({ orm, ...startup })).rejects.toThrow();
  expect(await moduleBuildsRepository(orm).findApproval(row.id)).toEqual(row);
});
