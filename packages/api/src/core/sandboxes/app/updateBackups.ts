import { randomUUID } from "node:crypto";

import type { Logger } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";

import { coreJournalHasPending } from "../../db";
import { broccoliUpdatesRepository, type BroccoliUpdate } from "../db";
import {
  updateBackupIdentity,
  type CompletedUpdateBackup,
  type UpdateBackupIdentity,
} from "../domain";
import { LiveBuildStartupError } from "./liveBuildStartup";
import { type RestoreResult, whileLogging } from "./recoverFailedRelease";

/** What the update row says before its backup replaces the database, and that it was rolled back. */
export interface UpdateRollbackReconciliation {
  phase: "UPDATE_STARTED";
}

type UpdateRecoveryReason = "BACKUP_UNVERIFIED" | "RESTORE_FAILED" | "RESTORE_UNCONFIRMED";

/** The from release when no start has served the state yet, so the previous release is unknown. */
const UNRECORDED_RELEASE = "UNRECORDED";

/** Live stays down with the update row untouched; the next start tries again. */
export class UpdateRecoveryRefused extends LiveBuildStartupError {
  constructor(readonly reason: UpdateRecoveryReason) {
    super(`Update recovery refused: ${reason}`);
  }
}

/** Puts back the backup of an update whose new release never served, before modules or migrations start. */
export async function rollbackPendingUpdate({
  transact,
  restore,
  release,
  logger,
}: {
  transact: Transact;
  restore: (
    identity: UpdateBackupIdentity,
    reconciliation: UpdateRollbackReconciliation,
  ) => Promise<RestoreResult>;
  release: string;
  logger: Logger;
}): Promise<void> {
  const started = await transact(async (tx) => {
    const updates = broccoliUpdatesRepository(tx);
    if (!(await updates.installed())) return null;
    return updates.started();
  });
  if (!started || started.toRelease === release) return;
  const identifiers = updateLogIds(started);
  const identity = updateBackupIdentity.safeParse(started.backupIdentity);
  if (!identity.success || identity.data.backupId !== started.id) {
    logger.error({ ...identifiers, reason: "BACKUP_UNVERIFIED" }, "Update restore failed");
    throw new UpdateRecoveryRefused("BACKUP_UNVERIFIED");
  }

  const restored = await restoreUpdate({
    restore,
    identity: identity.data,
    identifiers,
    logger,
  });
  const after = await readUpdateAfterRestore(transact, started.id);
  if (after !== "UPDATE_ROLLED_BACK") {
    const reason = restored.outcome === "RESTORED" ? "RESTORE_UNCONFIRMED" : restored.outcome;
    logger.error(
      { ...identifiers, ...restored.diagnosis, outcome: restored.outcome, reason },
      "Update restore failed",
    );
    throw new UpdateRecoveryRefused(reason);
  }
  logRolledBack(identifiers, restored, logger);
}

/** Backs up live before Broccoli's pending migrations run, recording the update served later. */
export async function backupBeforeUpdate({
  transact,
  backup,
  release,
  logger,
  clock = () => new Date(),
}: {
  transact: Transact;
  backup: {
    publishUpdate(identity: UpdateBackupIdentity): Promise<CompletedUpdateBackup>;
    readUpdate(identity: UpdateBackupIdentity): Promise<CompletedUpdateBackup | null>;
  };
  release: string;
  logger: Logger;
  clock?: () => Date;
}): Promise<void> {
  const state = await transact(async (tx) => {
    const updates = broccoliUpdatesRepository(tx);
    if (!(await updates.installed())) return null;
    return {
      lastServed: await updates.lastServedRelease(),
      started: await updates.started(),
      pending: await coreJournalHasPending(tx),
    };
  });
  if (!state?.pending || state.lastServed === release) return;
  await takeUpdateBackup({
    transact,
    backup,
    identity: pendingUpdateIdentity(state.started, state.lastServed, release),
    started: state.started,
    clock,
    logger,
  });
}

/** Marks the unserved update row served and records the release that served, when the start is ready. */
export async function markUpdateServed({
  transact,
  release,
  logger,
  clock = () => new Date(),
}: {
  transact: Transact;
  release: string;
  logger: Logger;
  clock?: () => Date;
}): Promise<void> {
  const served = await transact(async (tx) => {
    const updates = broccoliUpdatesRepository(tx);
    if (!(await updates.installed())) return null;
    const started = await updates.started();
    if (started && started.toRelease !== release) return null;
    const marked =
      started?.toRelease === release ? await updates.markServed(started.id, clock()) : null;
    await updates.saveLastServedRelease(release);
    return marked;
  });
  if (!served) return;
  logger.info(
    { backupId: served.id, fromRelease: served.fromRelease, toRelease: served.toRelease },
    "Update served",
  );
}

async function takeUpdateBackup({
  transact,
  backup,
  identity,
  started,
  clock,
  logger,
}: {
  transact: Transact;
  backup: {
    publishUpdate(identity: UpdateBackupIdentity): Promise<CompletedUpdateBackup>;
    readUpdate(identity: UpdateBackupIdentity): Promise<CompletedUpdateBackup | null>;
  };
  identity: UpdateBackupIdentity;
  started: BroccoliUpdate | null;
  clock: () => Date;
  logger: Logger;
}) {
  const fields = {
    backupId: identity.backupId,
    fromRelease: identity.fromRelease,
    toRelease: identity.toRelease,
  };
  try {
    const existing = await backup.readUpdate(identity);
    await backup.publishUpdate(identity);
    if (!existing) logger.info(fields, "Update backup taken");
    if (started) return;
    await transact(async (tx) => {
      await broccoliUpdatesRepository(tx).insertStarted({
        id: identity.backupId,
        fromRelease: identity.fromRelease,
        toRelease: identity.toRelease,
        backupIdentity: identity,
        startedAt: clock(),
      });
    });
  } catch (error) {
    logger.error(fields, "Update backup failed");
    throw error;
  }
}

function pendingUpdateIdentity(
  started: BroccoliUpdate | null,
  lastServed: string | null,
  release: string,
): UpdateBackupIdentity {
  const fromRelease = lastServed ?? UNRECORDED_RELEASE;
  if (!started) return { backupId: randomUUID(), fromRelease, toRelease: release };
  if (started.toRelease !== release) throw new Error("An unserved Broccoli update is pending");
  const identity = updateBackupIdentity.parse(started.backupIdentity);
  if (
    identity.backupId !== started.id ||
    identity.fromRelease !== fromRelease ||
    identity.toRelease !== release
  ) {
    throw new Error("The pending Broccoli update does not match its backup");
  }
  return identity;
}

function updateLogIds(update: Pick<BroccoliUpdate, "id" | "fromRelease" | "toRelease">) {
  return { backupId: update.id, fromRelease: update.fromRelease, toRelease: update.toRelease };
}

async function restoreUpdate({
  restore,
  identity,
  identifiers,
  logger,
}: {
  restore: (
    identity: UpdateBackupIdentity,
    reconciliation: UpdateRollbackReconciliation,
  ) => Promise<RestoreResult>;
  identity: UpdateBackupIdentity;
  identifiers: ReturnType<typeof updateLogIds>;
  logger: Logger;
}) {
  logger.info(identifiers, "Update restore started");
  const startedAt = performance.now();
  const elapsed = () => Math.round(performance.now() - startedAt);
  const result = await whileLogging(restore(identity, { phase: "UPDATE_STARTED" }), () =>
    logger.info({ ...identifiers, elapsedMs: elapsed() }, "Update restore still running"),
  );
  return { ...result, elapsedMs: elapsed() };
}

async function readUpdateAfterRestore(transact: Transact, id: string) {
  return transact(async (tx) => {
    const updates = broccoliUpdatesRepository(tx);
    if (!(await updates.installed())) return null;
    return (await updates.find(id))?.status ?? null;
  }).catch(() => null);
}

function logRolledBack(
  identifiers: ReturnType<typeof updateLogIds>,
  restored: { outcome: RestoreResult["outcome"]; elapsedMs: number },
  logger: Logger,
) {
  if (restored.outcome === "RESTORED") {
    logger.info({ ...identifiers, durationMs: restored.elapsedMs }, "Update rolled back");
  } else {
    logger.info(identifiers, "Update already rolled back");
  }
}
