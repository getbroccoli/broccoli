import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { claimFreshPackageRun, expect, sandboxTest as test, SYSTEM } from "#test/support";
import { sandboxRuns } from "../db";
import { createBuildApprovals } from "./buildApprovals";

const image = "sha256:" + "1".repeat(64);
const other = "sha256:" + "2".repeat(64);
const changed =
  "This sandbox run changed or ended. Review the current run or start a new sandbox test.";
const freshTest =
  "Start a new sandbox with this build on the current live release before approving it.";
const unwitnessed =
  "This run has no trusted package migration evidence. Start a new sandbox test with packages that declare their migrations.";

test.for([
  { reason: "missing baseline", message: freshTest },
  { reason: "stale baseline", message: freshTest },
  { reason: "different image", message: freshTest, releaseIdentity: other },
  { reason: "unidentified live image", message: freshTest, releaseIdentity: undefined },
  { reason: "wrong digest", message: changed },
  { reason: "superseded", message: changed },
  { reason: "not READY", message: changed },
  { reason: "not APPLIED", message: changed },
  { reason: "count only", message: unwitnessed },
  { reason: "reclaimed", message: unwitnessed },
])("refuses approval of a package build with $reason", async (row, { live, orm }) => {
  const { reason, message } = row;
  const { claim, service, control, receipt } = await claimFreshPackageRun(live, image);
  const input = { sandboxId: claim.sandboxId, runId: claim.id, buildDigest: receipt.buildDigest };
  if (reason !== "count only") {
    expect(await control.acknowledgeMigration(SYSTEM, claim.credential, receipt)).toBe(true);
  }
  let credential = claim.credential;
  if (reason === "reclaimed") {
    expect(
      await control.reportRunState(SYSTEM, credential, { state: "READY", releaseIdentity: image }),
    ).toBe(true);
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
    releaseIdentity: "releaseIdentity" in row ? row.releaseIdentity : image,
  });
  if (reason !== "superseded") {
    const review = await approvals.approvalForSandbox(live.owner, input.sandboxId, claim.id);
    expect.soft(review).toMatchObject({
      run: { id: claim.id, buildDigest: receipt.buildDigest },
      approval: null,
      refusal: reason === "wrong digest" ? null : message,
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
