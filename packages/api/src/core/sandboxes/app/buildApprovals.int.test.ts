import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { claimFreshPackageRun, expect, sandboxTest as test, SYSTEM } from "#test/support";
import { sandboxRuns } from "../db";
import { createBuildApprovals } from "./buildApprovals";

const image = "sha256:" + "1".repeat(64);
const other = "sha256:" + "2".repeat(64);
const changed = "This sandbox build has changed. Open the sandbox again to review it.";
const unwitnessed = "This run has no trusted package migration evidence.";

test.for([
  "missing baseline",
  "stale baseline",
  "wrong digest",
  "different image",
  "superseded",
  "not READY",
  "not APPLIED",
  "count only",
  "reclaimed",
] as const)("refuses approval of a package build with %s", async (reason, { live, orm }) => {
  const { claim, service, control, receipt } = await claimFreshPackageRun(live, image);
  const input = { sandboxId: claim.sandboxId, runId: claim.id, buildDigest: receipt.buildDigest };
  if (reason !== "count only") {
    expect(await control.acknowledgeMigration(SYSTEM, claim.credential, receipt)).toBe(true);
  }
  let credential = claim.credential;
  if (reason === "reclaimed") {
    const next = await control.claim(SYSTEM, "AGENT", image);
    expect(next?.id).toBe(claim.id);
    expect(next!.credential).not.toBe(credential);
    credential = next!.credential;
  }
  if (reason !== "not READY") {
    expect(
      await control.reportRunState(SYSTEM, credential, {
        state: "READY",
        releaseIdentity: image,
        journals: [{ journal: "example_migrations", applied: 1 }],
      }),
    ).toBe(true);
  }

  const run = eq(sandboxRuns.id, claim.id);
  if (reason === "missing baseline" || reason === "stale baseline") {
    await orm
      .update(sandboxRuns)
      .set({ baseBuildDigest: reason === "missing baseline" ? null : other })
      .where(run);
  }
  if (reason === "not APPLIED") await orm.update(sandboxRuns).set({ migrations: null }).where(run);
  if (reason === "wrong digest") input.buildDigest = other;
  if (reason === "superseded") {
    const next = await service.update(live.agent, { sandboxId: claim.sandboxId, packageIds: [] });
    expect(next.runId).not.toBe(claim.id);
  }

  const approvals = createBuildApprovals({
    ...live.dependencies,
    releaseIdentity: reason === "different image" ? other : image,
  });
  const message = reason === "count only" || reason === "reclaimed" ? unwitnessed : changed;
  if (
    reason === "count only" ||
    reason === "reclaimed" ||
    reason === "missing baseline" ||
    reason === "stale baseline"
  ) {
    expect(await approvals.approvalForSandbox(live.owner, input.sandboxId)).toMatchObject({
      run: { id: claim.id },
      approval: null,
      refusal: message,
    });
  }
  await expect(approvals.approveBuild(live.owner, input)).rejects.toMatchObject({
    code: "CONFLICT",
    message,
  });
});

test.for(["owner's write agent", "system"])(
  "refuses the %s before looking up an approval",
  async (caller, { live }) => {
    const approvals = createBuildApprovals({ ...live.dependencies, releaseIdentity: image });
    const input = { sandboxId: randomUUID(), runId: randomUUID(), buildDigest: image };
    await expect(
      approvals.approveBuild(caller === "system" ? SYSTEM : live.agent, input),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  },
);
