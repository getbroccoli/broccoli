import { z } from "zod";

import { RELEASE_IDENTITY } from "./releaseIdentity";
import type { ReleaseRevert } from "./releaseRevert";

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

/** The current live database saved before a revert replaces it, marked with that request. */
export const completedUndo = completedBackup.extend({ revertRequestedAt: z.iso.datetime() });

export type CompletedUndo = z.infer<typeof completedUndo>;

export const UPDATE_STATUSES = ["UPDATE_STARTED", "UPDATE_SERVED", "UPDATE_ROLLED_BACK"] as const;
export type UpdateStatus = (typeof UPDATE_STATUSES)[number];

/** Identifies the backup taken before a Broccoli update; the backup id is the update attempt's id. */
export const updateBackupIdentity = z.strictObject({
  backupId: z.uuid(),
  fromRelease: z.string().min(1),
  toRelease: z.string().min(1),
});

export const completedUpdateBackup = updateBackupIdentity.extend({
  formatVersion: z.literal(1),
  archiveBytes: z.number().int().positive(),
  archiveDigest: z.string().regex(RELEASE_IDENTITY),
});

export type UpdateBackupIdentity = z.infer<typeof updateBackupIdentity>;
export type CompletedUpdateBackup = z.infer<typeof completedUpdateBackup>;

export const backupAttemptIdentity = z.union([backupIdentity, updateBackupIdentity]);
export type BackupAttemptIdentity = z.infer<typeof backupAttemptIdentity>;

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

export function sameUpdateBackupIdentity(
  first: UpdateBackupIdentity,
  second: UpdateBackupIdentity,
): boolean {
  return (
    first.backupId === second.backupId &&
    first.fromRelease === second.fromRelease &&
    first.toRelease === second.toRelease
  );
}

/** The UUID shared by a backup attempt's archive, record and database row. */
export function backupAttemptId(identity: BackupAttemptIdentity): string {
  return "backupId" in identity ? identity.backupId : identity.releaseId;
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
  /** A reverted release carries the request and when it was put back. */
  revert?: ReleaseRevert | null;
};

/** The persisted update fields needed to identify and retain its backup archive. */
export type UpdateBackupRow = {
  id: string;
  fromRelease: string;
  toRelease: string;
  backupIdentity: UpdateBackupIdentity;
  status: string;
  startedAt: Date;
};

export function updateBackupRetention(rows: readonly UpdateBackupRow[]) {
  const entries = retentionUpdates(rows);
  if (!entries) return;
  entries.sort((left, right) =>
    left.row.startedAt.getTime() === right.row.startedAt.getTime()
      ? right.row.id.localeCompare(left.row.id)
      : right.row.startedAt.getTime() - left.row.startedAt.getTime(),
  );
  const kept = entries.filter(
    ({ row }, index) => index < KEPT_BACKUPS || row.status === "UPDATE_STARTED",
  );
  const keptIds = new Set(kept.map(({ row }) => row.id));
  const expired = entries.filter(({ row }) => !keptIds.has(row.id)).map(({ identity }) => identity);
  return expired.length ? { keep: kept.map(({ identity }) => identity), expired } : undefined;
}

export function releaseBackupRetention(rows: readonly ReleaseBackupRow[]) {
  const collected = retentionRows(rows);
  if (!collected) return;
  const { confirmed, reverted, pinned, failedOrder } = collected;
  confirmed.sort((left, right) =>
    left.order === right.order ? 0 : left.order > right.order ? -1 : 1,
  );
  if (confirmed.length && failedOrder >= confirmed[0]!.order) return;

  // The latest revert keeps its pre-release archive and its undo backup; older ones expire like any release.
  const { kept, expired: expiredReverts } = splitReverts(reverted);
  const keep = [
    ...confirmed.slice(0, KEPT_BACKUPS).map(({ identity }) => identity),
    ...kept.map(({ identity }) => identity),
  ];
  const expired = [...confirmed.slice(KEPT_BACKUPS), ...expiredReverts]
    .map(({ identity }) => identity)
    .filter(({ approvedBuildId }) => !pinned.has(approvedBuildId));
  return expired.length ? { keep, expired } : undefined;
}

type Confirmed = { order: bigint; identity: BackupIdentity };
type Reverted = { revertedAt: string | null; identity: BackupIdentity };

function retentionUpdates(rows: readonly UpdateBackupRow[]) {
  const entries: { row: UpdateBackupRow; identity: UpdateBackupIdentity }[] = [];
  for (const row of rows) {
    const identity = updateBackupIdentity.safeParse(row.backupIdentity);
    if (
      !identity.success ||
      identity.data.backupId !== row.id ||
      identity.data.fromRelease !== row.fromRelease ||
      identity.data.toRelease !== row.toRelease ||
      !UPDATE_STATUSES.includes(row.status as UpdateStatus) ||
      !Number.isFinite(row.startedAt.getTime())
    ) {
      return undefined;
    }
    entries.push({ row, identity: identity.data });
  }
  return entries;
}

function retentionRows(
  rows: readonly ReleaseBackupRow[],
):
  | { confirmed: Confirmed[]; reverted: Reverted[]; pinned: Set<string>; failedOrder: bigint }
  | undefined {
  const confirmed: Confirmed[] = [];
  const reverted: Reverted[] = [];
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

    // A refused release, or a failed or reverted one put back, keeps its own archive and its predecessor.
    if (
      isUnordered(row) &&
      (phase === "RELEASE_REFUSED" || phase === "RELEASE_FAILED" || phase === "RELEASE_REVERTED")
    ) {
      if (row.baseReleasedBuildId) pinned.add(row.baseReleasedBuildId);
      if (phase === "RELEASE_REVERTED") {
        reverted.push({ revertedAt: row.revert?.revertedAt ?? null, identity: identity.data });
      }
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
  return { confirmed, reverted, pinned, failedOrder };
}

function splitReverts(reverted: readonly Reverted[]) {
  const newestRevertedAt = reverted
    .map(({ revertedAt }) => revertedAt)
    .filter((at) => at !== null)
    .sort()
    .at(-1);
  return {
    kept: reverted.filter(
      ({ revertedAt }) => revertedAt === null || revertedAt === newestRevertedAt,
    ),
    expired: reverted.filter(
      ({ revertedAt }) => revertedAt !== null && revertedAt !== newestRevertedAt,
    ),
  };
}

function isUnordered(row: ReleaseBackupRow) {
  return row.activationOrder === null && row.releasedAt === null;
}

const KEPT_BACKUPS = 3;
