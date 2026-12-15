import { type ChildProcess, spawn } from "node:child_process";
import type { FileHandle } from "node:fs/promises";
import type { Readable } from "node:stream";

import type { Db } from "pg-boss";
import { z } from "zod";

import type {
  ReleaseReconciliation,
  RestoreDiagnosis,
  RestoreResult,
  UpdateRollbackReconciliation,
} from "../app";
import {
  backupAttemptIdentity,
  type BackupAttemptIdentity,
  completedBackup,
  completedUpdateBackup,
  failedMigration,
  RELEASE_FAILURES,
  releaseRevert,
  sameBackupIdentity,
  sameUpdateBackupIdentity,
} from "../domain";
import {
  RECONCILE_FAILED_RELEASE,
  RECONCILE_REVERTED_RELEASE,
  RECONCILE_ROLLED_BACK_UPDATE,
  RESTORE_PREFIX,
} from "./backupRestoreSql";
import { PG_RESTORE, PSQL } from "./postgresTools";
import { recoveryBlockers } from "./recoveryBlockers";
import { withVerifiedBackup } from "./releaseBackups";
import type { ArchiveEvidence } from "./releaseBackupFiles";

type RestoreInstallation = {
  env: NodeJS.ProcessEnv | undefined;
  dataDir: string;
  owner: { readonly db: Pick<Db, "executeSql">; readonly lost: AbortSignal };
};

/**
 * Replaces live's database with the verified backup of an attempt and reconciles it, in one
 * transaction that commits only while the writer session still holds the writer lock.
 */
export async function restoreBackup(
  { env, dataDir, owner }: RestoreInstallation,
  identity: BackupAttemptIdentity,
  reconciliation: ReleaseReconciliation | UpdateRollbackReconciliation,
): Promise<RestoreResult> {
  const attempt = backupAttemptIdentity.parse(identity);
  const variables = restoreVariables(attempt, reconciliation);
  if (!env) return { outcome: "RESTORE_FAILED", diagnosis: { cause: "NO_DIRECT_CONNECTION" } };
  const { rows } = await owner.db.executeSql("select pg_catalog.pg_backend_pid() as pid");
  const { pid } = z.strictObject({ pid: z.number().int().positive() }).parse(rows[0]);
  // Checked before psql starts too, as the prefix's own statements would already fire one.
  if ((await recoveryBlockers(owner.db)).eventTriggers) {
    return { outcome: "RESTORE_FAILED", diagnosis: { cause: "EVENT_TRIGGER" } };
  }
  const rest = { ...variables, writer_pid: String(pid) };
  const run =
    "backupId" in attempt
      ? await restoreArchive({
          dataDir,
          env,
          owner,
          attemptId: attempt.backupId,
          schema: completedUpdateBackup,
          accept: (record) => sameUpdateBackupIdentity(record, attempt),
          variables: rest,
          suffix: RECONCILE_ROLLED_BACK_UPDATE,
        })
      : await restoreArchive({
          dataDir,
          env,
          owner,
          attemptId: attempt.releaseId,
          schema: completedBackup,
          accept: (record) => sameBackupIdentity(record, attempt),
          variables: rest,
          suffix:
            reconciliation.phase === "RELEASED"
              ? RECONCILE_REVERTED_RELEASE
              : RECONCILE_FAILED_RELEASE,
        });
  if (run === null) return { outcome: "BACKUP_UNVERIFIED" };
  return run.restored
    ? { outcome: "RESTORED" }
    : { outcome: "RESTORE_FAILED", diagnosis: run.diagnosis };
}

function restoreVariables(
  attempt: BackupAttemptIdentity,
  expected: ReleaseReconciliation | UpdateRollbackReconciliation,
) {
  const common = {
    attempt_kind: "backupId" in attempt ? "BROCCOLI_UPDATE" : "MODULE_RELEASE",
    attempt_id: "backupId" in attempt ? attempt.backupId : attempt.releaseId,
    backup_identity: JSON.stringify(attempt),
    release_id: "",
    approved_build_id: "",
    build_digest: "",
    base_released_build_id: "",
    base_build_digest: "",
    phase: "",
    activation_order: "",
    failure: "",
    failed_migration: "",
    revert: "",
    from_release: "",
    to_release: "",
  };
  if ("backupId" in attempt) {
    updateRollbackReconciliation.parse(expected);
    return { ...common, from_release: attempt.fromRelease, to_release: attempt.toRelease };
  }
  const release = releaseReconciliation.parse(expected);
  const failure = release.phase === "RELEASED" ? null : release;
  return {
    ...common,
    release_id: attempt.releaseId,
    approved_build_id: attempt.approvedBuildId,
    build_digest: attempt.buildDigest,
    base_released_build_id: attempt.baseReleasedBuildId ?? "",
    base_build_digest: attempt.baseBuildDigest,
    phase: release.phase,
    activation_order: release.activationOrder.toString(),
    failure: failure?.failure ?? "",
    failed_migration: failure?.failedMigration ? JSON.stringify(failure.failedMigration) : "",
    revert: release.phase === "RELEASED" ? JSON.stringify(release.revert) : "",
  };
}

const updateRollbackReconciliation = z.strictObject({ phase: z.literal("UPDATE_STARTED") });

const releaseReconciliation = z.union([
  z.strictObject({
    phase: z.enum(["RELEASE_ACTIVATED", "RELEASE_FAILED"]),
    activationOrder: z.bigint().positive(),
    failure: z.enum(RELEASE_FAILURES),
    failedMigration: failedMigration.nullable(),
  }),
  z.strictObject({
    phase: z.literal("RELEASED"),
    activationOrder: z.bigint().positive(),
    revert: releaseRevert.refine((revert) => revert.revertedAt !== null),
  }),
]);

async function restoreArchive<T extends ArchiveEvidence>({
  dataDir,
  env,
  owner,
  attemptId,
  schema,
  accept,
  variables,
  suffix,
}: {
  dataDir: string;
  env: NodeJS.ProcessEnv;
  owner: RestoreInstallation["owner"];
  attemptId: string;
  schema: z.ZodType<T>;
  accept: (record: T) => boolean;
  variables: Record<string, string>;
  suffix: string;
}) {
  return withVerifiedBackup(
    dataDir,
    attemptId,
    schema,
    accept,
    (backup, archive) =>
      runRestore(
        { archive, bytes: backup.record.archiveBytes },
        env,
        variables,
        suffix,
        owner.lost,
      ),
    owner.lost,
  );
}

/** Pipes the archive's script between the fixed prefix and suffix into one psql transaction. */
async function runRestore(
  { archive, bytes }: { archive: FileHandle; bytes: number },
  env: NodeJS.ProcessEnv,
  variables: Record<string, string>,
  suffix: string,
  lost: AbortSignal,
): Promise<{ restored: boolean; diagnosis: RestoreDiagnosis }> {
  if (lost.aborted) return { restored: false, diagnosis: { writerLost: true } };
  const { script, psql } = spawnRestore(env, variables, lost);
  const sqlState = lastSqlState(psql.stderr);
  let failed = false;
  const fail = () => {
    failed = true;
    script.kill("SIGKILL");
    psql.kill("SIGKILL");
  };
  const source = archive.createReadStream({ start: 0, end: bytes - 1, autoClose: false });
  const streams: NodeJS.EventEmitter[] = [source, script, script.stdout, psql, psql.stdin];
  for (const stream of streams) stream.on("error", fail);
  // pg_restore may stop reading before the archive ends; its exit status decides.
  script.stdin.on("error", () => {});
  source.pipe(script.stdin);
  psql.stdin.write(RESTORE_PREFIX + unsetAll(variables));
  script.stdout.pipe(psql.stdin, { end: false });
  const scripted = exitOf(script).then((status) => {
    // Without the suffix the guard row stays, so psql's commit at end of input fails.
    if (status === 0 && !failed && !lost.aborted) psql.stdin.end(suffix);
    else fail();
    return status;
  });
  const [psqlExit, pgRestoreExit] = await Promise.all([exitOf(psql), scripted]);
  source.destroy();
  return {
    restored: psqlExit === 0 && !failed && !lost.aborted,
    diagnosis: {
      pgRestoreExit,
      psqlExit,
      writerLost: lost.aborted,
      sqlState: sqlState(),
    },
  };
}

function spawnRestore(
  env: NodeJS.ProcessEnv,
  variables: Record<string, string>,
  lost: AbortSignal,
) {
  const killed = { signal: lost, killSignal: "SIGKILL" as const };
  const script = spawn(PG_RESTORE, ["--file=-"], {
    ...killed,
    env: { LC_ALL: "C" },
    stdio: ["pipe", "pipe", "ignore"],
  });
  const psql = spawn(PSQL, psqlArguments(variables), {
    ...killed,
    env,
    stdio: ["pipe", "ignore", "pipe"],
  });
  return { script, psql };
}

/** With VERBOSITY=sqlstate psql reports only the code, never a message that could carry data. */
function lastSqlState(stderr: Readable) {
  let errors = "";
  stderr.setEncoding("utf8").on("data", (chunk: string) => {
    errors = (errors + chunk).slice(-4096);
  });
  return () => [...errors.matchAll(/ERROR:\s+([0-9A-Z]{5})\b/g)].at(-1)?.[1] ?? null;
}

/** The archive's own SQL may spell `:name`; psql must not replace it once the prefix ran. */
function unsetAll(variables: Record<string, string>) {
  return Object.keys(variables)
    .map((name) => `\\unset ${name}\n`)
    .join("");
}

/** Settles once the child and its pipes close, also after a spawn error or a kill. */
function exitOf(child: ChildProcess): Promise<number | null> {
  return new Promise((resolve) => child.once("close", resolve));
}

function psqlArguments(variables: Record<string, string>) {
  return [
    "--no-psqlrc",
    "--quiet",
    "--no-password",
    "--single-transaction",
    "--set=ON_ERROR_STOP=1",
    "--set=VERBOSITY=sqlstate",
    ...Object.entries(variables).map(([name, value]) => `--set=${name}=${value}`),
    "--file=-",
  ];
}
