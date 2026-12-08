import { z } from "zod";

import { RELEASE_IDENTITY } from "./releaseIdentity";

export const backupIdentity = z.strictObject({
  releaseId: z.uuid(),
  approvedBuildId: z.uuid(),
  buildDigest: z.string().regex(RELEASE_IDENTITY),
  baseReleasedBuildId: z.uuid().nullable(),
  baseBuildDigest: z.string().regex(RELEASE_IDENTITY),
});

/** Durable before activation and outside the database that a recovery replaces. */
export const completedBackup = backupIdentity.extend({
  formatVersion: z.literal(1),
  archiveBytes: z.number().int().positive(),
  archiveDigest: z.string().regex(RELEASE_IDENTITY),
});

export type BackupIdentity = z.infer<typeof backupIdentity>;
export type CompletedBackup = z.infer<typeof completedBackup>;

export interface VerifiedReleaseBackup {
  record: CompletedBackup;
  recordDigest: string;
}

export function sameBackupIdentity(first: BackupIdentity, second: BackupIdentity): boolean {
  return (
    first.releaseId === second.releaseId &&
    first.approvedBuildId === second.approvedBuildId &&
    first.buildDigest === second.buildDigest &&
    first.baseReleasedBuildId === second.baseReleasedBuildId &&
    first.baseBuildDigest === second.baseBuildDigest
  );
}

/** The persisted release fields needed to identify and retain backup archives. */
export type ReleaseBackupRow = {
  id: string;
  releaseId: string | null;
  buildDigest: string;
  baseReleasedBuildId: string | null;
  baseBuildDigest: string;
  phase: string | null;
  failure: string | null;
  releasedAt: Date | null;
  activationOrder: bigint | null;
};

export function releaseBackupRetention(rows: readonly ReleaseBackupRow[]) {
  const confirmed: { order: bigint; identity: BackupIdentity }[] = [];
  const pinned = new Set<string>();
  let failedOrder = 0n;
  for (const row of rows) {
    const { phase, activationOrder: order, releasedAt } = row;
    if (
      phase === null &&
      row.releaseId === null &&
      order === null &&
      releasedAt === null &&
      row.failure === null
    ) {
      continue;
    }
    const identity = backupIdentity.safeParse({
      releaseId: row.releaseId,
      approvedBuildId: row.id,
      buildDigest: row.buildDigest,
      baseReleasedBuildId: row.baseReleasedBuildId,
      baseBuildDigest: row.baseBuildDigest,
    });
    if (!identity.success) return;

    // A refused release, or a failed one put back, keeps its own archive and its predecessor.
    if (isUnordered(row) && (phase === "RELEASE_REFUSED" || phase === "RELEASE_FAILED")) {
      if (row.baseReleasedBuildId) pinned.add(row.baseReleasedBuildId);
      continue;
    }
    if (order === null || order <= 0n) return;
    if (phase === "RELEASE_FAILED" && releasedAt === null) {
      if (row.baseReleasedBuildId) pinned.add(row.baseReleasedBuildId);
      if (order > failedOrder) failedOrder = order;
      continue;
    }
    if (phase !== "RELEASED" || row.failure !== null || !releasedAt) return;
    if (!Number.isFinite(releasedAt.getTime())) return;
    confirmed.push({ order, identity: identity.data });
  }

  confirmed.sort((left, right) => {
    if (left.order === right.order) return 0;
    return left.order > right.order ? -1 : 1;
  });
  if (confirmed.length <= KEPT_RELEASE_BACKUPS || failedOrder >= confirmed[0]!.order) return;
  return {
    keep: confirmed.slice(0, KEPT_RELEASE_BACKUPS).map(({ identity }) => identity),
    expired: confirmed
      .slice(KEPT_RELEASE_BACKUPS)
      .map(({ identity }) => identity)
      .filter(({ approvedBuildId }) => !pinned.has(approvedBuildId)),
  };
}

function isUnordered(row: ReleaseBackupRow) {
  return row.activationOrder === null && row.releasedAt === null;
}

const KEPT_RELEASE_BACKUPS = 3;
