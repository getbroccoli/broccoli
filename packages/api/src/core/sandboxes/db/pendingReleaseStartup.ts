import { and, eq, isNull, sql } from "drizzle-orm";
import { ormOf, type Tx } from "@getbroccoli/sdk/db";

import type { BackupIdentity } from "../domain";
import { moduleBuilds } from "./moduleBuildsTable";

export type StartupReleaseRefusal =
  "BACKUP_FAILED" | "BACKUP_SPACE" | "LIVE_BUILD_CHANGED" | "RELEASE_UNAVAILABLE";

/** Keeps the exact predecessor timestamp for the activation compare-and-set. */
export async function confirmedReleaseTime(tx: Tx, id: string): Promise<string> {
  const [row] = await ormOf(tx)
    .select({
      at: sql<string>`to_char(${moduleBuilds.releasedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    })
    .from(moduleBuilds)
    .where(and(eq(moduleBuilds.id, id), eq(moduleBuilds.phase, "RELEASED")));
  if (!row?.at) throw new Error("The confirmed release changed during startup");
  return row.at;
}

/** Records a refusal only for the same unactivated request, under the release lock. */
export async function refusePendingRelease(
  tx: Tx,
  request: BackupIdentity,
  refusal: StartupReleaseRefusal,
) {
  const [changed] = await ormOf(tx)
    .update(moduleBuilds)
    .set({ phase: "RELEASE_REFUSED", failure: refusal })
    .where(
      and(
        eq(moduleBuilds.id, request.approvedBuildId),
        eq(moduleBuilds.releaseId, request.releaseId),
        eq(moduleBuilds.buildDigest, request.buildDigest),
        sql`${moduleBuilds.baseReleasedBuildId} is not distinct from ${request.baseReleasedBuildId}::uuid`,
        eq(moduleBuilds.baseBuildDigest, request.baseBuildDigest),
        eq(moduleBuilds.phase, "RELEASE_REQUESTED"),
        isNull(moduleBuilds.activationOrder),
        isNull(moduleBuilds.releasedAt),
      ),
    )
    .returning({ id: moduleBuilds.id });
  if (!changed) throw new Error("The pending release changed during startup");
}
