import { type ChildProcess, spawn } from "node:child_process";
import type { FileHandle } from "node:fs/promises";
import type { Readable } from "node:stream";

import type { Db } from "pg-boss";
import { z } from "zod";

import type { ReleaseReconciliation, RestoreDiagnosis, RestoreResult } from "../app";
import {
  backupIdentity,
  type BackupIdentity,
  failedMigration,
  RELEASE_FAILURES,
  releaseRevert,
} from "../domain";
import { PG_RESTORE, PSQL } from "./postgresTools";
import { recoveryBlockers } from "./recoveryBlockers";
import { withVerifiedReleaseBackup } from "./releaseBackups";

type RestoreInstallation = {
  env: NodeJS.ProcessEnv | undefined;
  dataDir: string;
  owner: { readonly db: Pick<Db, "executeSql">; readonly lost: AbortSignal };
};

/**
 * Replaces live's database with the verified backup and reconciles the release, in one transaction
 * that commits only while the writer session still holds the writer lock.
 */
export async function restoreReleaseBackup(
  { env, dataDir, owner }: RestoreInstallation,
  identity: BackupIdentity,
  reconciliation: ReleaseReconciliation,
): Promise<RestoreResult> {
  const variables = restoreVariables(backupIdentity.parse(identity), reconciliation);
  if (!env) return { outcome: "RESTORE_FAILED", diagnosis: { cause: "NO_DIRECT_CONNECTION" } };
  const { rows } = await owner.db.executeSql("select pg_catalog.pg_backend_pid() as pid");
  const { pid } = z.strictObject({ pid: z.number().int().positive() }).parse(rows[0]);
  // Checked before psql starts too, as the prefix's own statements would already fire one.
  if ((await recoveryBlockers(owner.db)).eventTriggers) {
    return { outcome: "RESTORE_FAILED", diagnosis: { cause: "EVENT_TRIGGER" } };
  }
  const run = await withVerifiedReleaseBackup(
    dataDir,
    identity,
    (backup, archive) =>
      runRestore(
        { archive, bytes: backup.record.archiveBytes },
        env,
        { ...variables, writer_pid: String(pid) },
        reconciliation.phase === "RELEASED" ? RECONCILE_REVERTED_RELEASE : RECONCILE_FAILED_RELEASE,
        owner.lost,
      ),
    owner.lost,
  );
  if (run === null) return { outcome: "BACKUP_UNVERIFIED" };
  return run.restored
    ? { outcome: "RESTORED" }
    : { outcome: "RESTORE_FAILED", diagnosis: run.diagnosis };
}

function restoreVariables(identity: BackupIdentity, expected: ReleaseReconciliation) {
  const reconciliation = releaseReconciliation.parse(expected);
  const failure = reconciliation.phase === "RELEASED" ? null : reconciliation;
  return {
    release_id: identity.releaseId,
    approved_build_id: identity.approvedBuildId,
    build_digest: identity.buildDigest,
    base_released_build_id: identity.baseReleasedBuildId ?? "",
    base_build_digest: identity.baseBuildDigest,
    phase: reconciliation.phase,
    activation_order: reconciliation.activationOrder.toString(),
    failure: failure?.failure ?? "",
    failed_migration: failure?.failedMigration ? JSON.stringify(failure.failedMigration) : "",
    revert: reconciliation.phase === "RELEASED" ? JSON.stringify(reconciliation.revert) : "",
  };
}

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

// Commit only after the suffix removes the guard row; checks the release row and writer, then
// drops every schema the failed start may have changed and recreates `public` as PostgreSQL 18 has it.
const RESTORE_PREFIX = String.raw`
set client_connection_check_interval = '1s';
-- Only the prefix drops objects others could hold; the archive's own SET does not reach it.
set lock_timeout = '30s';
create temporary table restore_guard_key (id int primary key);
create temporary table restore_guard (
  id int references pg_temp.restore_guard_key deferrable initially deferred
);
insert into pg_temp.restore_guard values (1);
create temporary table release_restore as select
  :'release_id'::uuid as release_id,
  :'approved_build_id'::uuid as approved_build_id,
  :'build_digest'::text as build_digest,
  nullif(:'base_released_build_id', '')::uuid as base_released_build_id,
  :'base_build_digest'::text as base_build_digest,
  :'phase'::text as phase,
  :'activation_order'::bigint as activation_order,
  :'failure'::text as failure,
  nullif(:'failed_migration', '')::jsonb as failed_migration,
  nullif(:'revert', '')::jsonb as revert,
  :'writer_pid'::int as writer_pid, (select live_copy from public.sandbox_settings) as live_copy;
select pg_catalog.pg_advisory_xact_lock(4346447, 5391692);
do $$
declare expected record;
begin
  select * into strict expected from pg_temp.release_restore;
  if exists (select 1 from pg_catalog.pg_event_trigger) then
    raise exception 'An event trigger would run during the restore' using errcode = '55000';
  end if;
  if not exists (
    select 1 from pg_catalog.pg_locks
    where pid = expected.writer_pid and locktype = 'advisory'
      and database = (select oid from pg_catalog.pg_database where datname = pg_catalog.current_database())
      and classid = 4346447 and objid = 4999510 and objsubid = 2
      and mode = 'ExclusiveLock' and granted
  ) then
    raise exception 'The writer session does not hold the writer lock' using errcode = 'BR001';
  end if;
  if not exists (
    select 1 from public.module_builds
    where id = expected.approved_build_id and release_id = expected.release_id
      and phase = expected.phase and activation_order = expected.activation_order
      and (
        (expected.phase = 'RELEASED' and released_at is not null
          and expected.revert is not null
          and revert is not null
          and revert->>'requestedAt' = expected.revert->>'requestedAt'
          and revert->>'evidence' = expected.revert->>'evidence')
        or (expected.phase <> 'RELEASED' and released_at is null)
      )
  ) then
    raise exception 'The release changed before the restore' using errcode = '40001';
  end if;
end $$;
do $$
declare schema_name name;
begin
  for schema_name in
    select nspname from pg_catalog.pg_namespace
    where nspname <> 'information_schema' and nspname !~ '^pg_'
  loop
    execute pg_catalog.format('drop schema %I cascade', schema_name);
  end loop;
end $$;
create schema public authorization pg_database_owner;
grant usage on schema public to public;
comment on schema public is 'standard public schema';
`;

// The archive's script empties search_path, so everything here is schema-qualified.
const RECONCILE_FAILED_RELEASE = String.raw`
do $$
declare expected record;
begin
  select * into strict expected from pg_temp.release_restore;
  update public.module_builds
  set phase = 'RELEASE_FAILED', failure = expected.failure,
    failed_migration = expected.failed_migration
  where id = expected.approved_build_id and release_id = expected.release_id
    and build_digest = expected.build_digest
    and base_released_build_id is not distinct from expected.base_released_build_id
    and base_build_digest = expected.base_build_digest
    and phase = 'RELEASE_REQUESTED' and activation_order is null and released_at is null;
  if not found then
    raise exception 'The backup does not hold the requested release' using errcode = 'P0002';
  end if;
  delete from pg_temp.restore_guard;
  if not exists (
    select 1 from pg_catalog.pg_locks
    where pid = expected.writer_pid and locktype = 'advisory'
      and database = (select oid from pg_catalog.pg_database where datname = pg_catalog.current_database())
      and classid = 4346447 and objid = 4999510 and objsubid = 2
      and mode = 'ExclusiveLock' and granted
  ) then
    raise exception 'The writer session lost the writer lock' using errcode = 'BR001';
  end if;
end $$;
`;

// The revert's release row and undone effects: everyone signs in again, runs lose authority, jobs never run.
const RECONCILE_REVERTED_RELEASE = String.raw`
do $$
declare expected record;
begin
  select * into strict expected from pg_temp.release_restore;
  update public.module_builds
  set phase = 'RELEASE_REVERTED', revert = expected.revert
  where id = expected.approved_build_id and release_id = expected.release_id
    and build_digest = expected.build_digest
    and base_released_build_id is not distinct from expected.base_released_build_id
    and base_build_digest = expected.base_build_digest
    and phase = 'RELEASE_REQUESTED' and activation_order is null and released_at is null;
  if not found then
    raise exception 'The backup does not hold the requested release' using errcode = 'P0002';
  end if;
  delete from public.oauth_access_token;
  delete from public.oauth_refresh_token;
  delete from public.session; delete from public.oauth_consent;
  update public.agent_tokens set revoked_at = now() where revoked_at is null;
  update public.sandbox_runs
  set state = 'ENDED', end_reason = 'LIVE_REVERTED', ended_at = now(), credential_hash = null where ended_at is null;
  update public.sandboxes set ready_digest = null where ready_digest = expected.build_digest; update public.sandbox_settings set live_copy = expected.live_copy;
  if pg_catalog.to_regclass('pgboss.job') is not null then
    update pgboss.job
    set state = 'cancelled', completed_on = now()
    where state < 'completed';
  end if;
  delete from pg_temp.restore_guard;
  if not exists (
    select 1 from pg_catalog.pg_locks
    where pid = expected.writer_pid and locktype = 'advisory'
      and database = (select oid from pg_catalog.pg_database where datname = pg_catalog.current_database())
      and classid = 4346447 and objid = 4999510 and objsubid = 2
      and mode = 'ExclusiveLock' and granted
  ) then
    raise exception 'The writer session lost the writer lock' using errcode = 'BR001';
  end if;
end $$;
`;
