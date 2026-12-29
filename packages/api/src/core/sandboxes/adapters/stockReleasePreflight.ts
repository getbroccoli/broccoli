import { execFile, spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, lstat, readFile, realpath, statfs } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

import type { Logger } from "@getbroccoli/sdk";
import type { Db } from "pg-boss";
import { z } from "zod";

import type { ReleaseReconciliation, UpdateRollbackReconciliation } from "../app";
import type { BackupAttemptIdentity } from "../domain";
import { PG_DUMP, PG_RESTORE, PSQL } from "./postgresTools";
import { recoveryBlockers } from "./recoveryBlockers";
import { createReleaseBackups } from "./releaseBackups";
import type { ReleaseBackupMirror } from "./releaseBackupMirror";
import { withRemoteCopy } from "./remoteCopyBackups";
import { restoreBackup } from "./backupRestore";
import type { ObjectStorage } from "./s3ObjectStorage";

const BACKUP_TIMEOUT_MS = 15 * 60_000;
const releaseUnavailable = {
  reason: "RELEASE_UNAVAILABLE",
  message: "This installation cannot release builds.",
} as const;
const backupStorageUnavailable = {
  reason: "RELEASE_UNAVAILABLE",
  message: "The live backup volume is unavailable.",
} as const;
const backupStorageUnreachable = {
  reason: "RELEASE_UNAVAILABLE",
  message: "The backup storage cannot be reached.",
} as const;
const backupSpaceUnavailable = {
  reason: "BACKUP_SPACE",
  message: "Not enough space to back up live’s database.",
} as const;
const run = promisify(execFile);

type StockReleaseInstallation = {
  databaseUrl: string;
  dataDir: string;
  /** Where backups are kept off this machine; the data folder is then only scratch space. */
  remote?: { storage: ObjectStorage; mirror: ReleaseBackupMirror; logger: Logger };
  owner: { readonly db: Pick<Db, "executeSql">; readonly lost: AbortSignal };
};

/** Checks, publishes and restores the stock backup while the native writer remains held. */
export function stockReleaseBackup({
  databaseUrl,
  dataDir,
  owner,
  remote,
}: StockReleaseInstallation) {
  const env = directPostgresEnvironment(databaseUrl);
  const backups = createReleaseBackups(dataDir, {
    async beforeDump() {
      const problem = await refusal();
      if (problem) throw new Error(problem.message);
    },
    dump: (archive) =>
      runTool(
        PG_DUMP,
        ["--no-password", "--format=custom", "--lock-wait-timeout=5000"],
        env,
        owner.lost,
        archive.fd,
      ),
    verify: (archive) => runTool(PG_RESTORE, ["--list", archive], {}, owner.lost),
  });
  // Only a passing check is kept, so a slow or failed version call is retried.
  let toolsAre18 = false;
  async function refusal({ checkSpace = true } = {}) {
    owner.lost.throwIfAborted();
    if (!env) return releaseUnavailable;
    // Recovery restores with psql, so a release needs it too.
    toolsAre18 ||= (await Promise.all([PG_DUMP, PG_RESTORE, PSQL].map(toolIs18))).every(Boolean);
    if (!toolsAre18) return releaseUnavailable;
    if (remote) {
      if (!(await remote.storage.reachable(owner.lost))) return backupStorageUnreachable;
    } else if (!(await backupVolumeIsPersistent(dataDir))) {
      return backupStorageUnavailable;
    }

    const { rows } = await owner.db.executeSql(stockReleaseDatabase);
    const state = stockDatabase.safeParse(rows[0]);
    if (!state.success || !state.data.supported) return releaseUnavailable;
    const { largeObjects, eventTriggers } = await recoveryBlockers(owner.db);
    if (largeObjects || eventTriggers) return releaseUnavailable;
    const space = checkSpace ? await statfs(dataDir, { bigint: true }).catch(() => null) : null;
    owner.lost.throwIfAborted();
    if (!checkSpace) return null;
    if (!space) return backupStorageUnavailable;
    // A remote copy is sealed in the folder before it is stored, so it needs a third copy's room.
    const copies = remote ? 3n : 2n;
    return space.bavail * space.bsize >= BigInt(state.data.bytes) * copies + 16n * 1024n ** 2n
      ? null
      : backupSpaceUnavailable;
  }
  const stored = remote ? withRemoteCopy(backups, remote, owner.lost) : backups;
  return {
    refusal,
    read: stored.read.bind(stored),
    publish: stored.publish.bind(stored),
    publishUpdate: stored.publishUpdate.bind(stored),
    publishUndo: stored.publishUndo.bind(stored),
    readUpdate: stored.readUpdate.bind(stored),
    restore: async (
      identity: BackupAttemptIdentity,
      reconciliation: ReleaseReconciliation | UpdateRollbackReconciliation,
    ) => {
      const attemptId = "backupId" in identity ? identity.backupId : identity.releaseId;
      await remote?.mirror.hydrate(attemptId, owner.lost).catch(() => undefined);
      return restoreBackup({ env, dataDir, owner }, identity, reconciliation);
    },
    async backupsForRetention() {
      if (remote || (await backupVolumeIsPersistent(dataDir))) return stored;
    },
  };
}

/** The trusted stock connection uses the isolated Compose network and no TLS override. */
export function directPostgresEnvironment(connection: string): NodeJS.ProcessEnv | undefined {
  if (process.env.PGSSLMODE && process.env.PGSSLMODE !== "disable") return;
  try {
    const url = new URL(connection);
    if (
      !["postgres:", "postgresql:"].includes(url.protocol) ||
      url.search ||
      url.hash ||
      !url.hostname ||
      !url.username ||
      url.pathname.length < 2
    ) {
      return;
    }
    return {
      PGHOST: url.hostname.replace(/^\[(.*)\]$/, "$1"),
      PGPORT: url.port || "5432",
      PGUSER: decodeURIComponent(url.username),
      PGPASSWORD: decodeURIComponent(url.password),
      PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
      PGCONNECT_TIMEOUT: "5",
      PGPASSFILE: "/dev/null",
      PGSSLMODE: "disable",
      LC_ALL: "C",
    };
  } catch {
    return undefined;
  }
}

async function backupVolumeIsPersistent(dataDir: string) {
  try {
    if (dataDir !== "/data" || (await realpath(dataDir)) !== dataDir) return false;
    const mounts = (await readFile("/proc/self/mountinfo", "utf8")).split("\n");
    const volume = mounts.find((row) => row.split(" ")[4] === dataDir);
    const fileSystem = volume?.split(" - ")[1]?.split(" ")[0];
    if (!fileSystem || ["tmpfs", "ramfs", "overlay"].includes(fileSystem)) return false;

    const backup = join(dataDir, "backups");
    const folder = await lstat(backup).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    if (
      folder &&
      (!folder.isDirectory() ||
        folder.uid !== process.getuid?.() ||
        (folder.mode & 0o777) !== 0o700)
    ) {
      return false;
    }
    if (mounts.some((row) => row.split(" ")[4]?.startsWith(`${dataDir}/`))) return false;
    await access(folder ? backup : dataDir, constants.W_OK | constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export async function toolIs18(tool: string) {
  const output = await run(tool, ["--version"], {
    env: { LC_ALL: "C" },
    maxBuffer: 1024,
    timeout: 5_000,
  }).catch(() => null);
  return /\(PostgreSQL\) 18\./.test(output?.stdout ?? "");
}

/** A PostgreSQL client tool, started: its process, and the promise of its clean exit. */
export function startTool(
  tool: string,
  args: string[],
  env: NodeJS.ProcessEnv | undefined,
  ownerLost: AbortSignal,
  stdio: readonly ["ignore" | "pipe" | number, "ignore" | "pipe" | number] = ["ignore", "ignore"],
) {
  if (!env) throw new Error("Unsupported backup connection");
  const deadline = AbortSignal.any([ownerLost, AbortSignal.timeout(BACKUP_TIMEOUT_MS)]);
  if (deadline.aborted) throw new Error("PostgreSQL backup tool cancelled");
  const child = spawn(tool, args, {
    env,
    signal: deadline,
    killSignal: "SIGKILL",
    stdio: [stdio[0], stdio[1], "ignore"],
  });
  const done = new Promise<void>((resolve, reject) => {
    let failed = false;
    // Keep the archive file open until the child and its stdio have closed.
    child.once("error", () => {
      failed = true;
    });
    child.once("close", (status) => {
      if (status === 0 && !failed && !deadline.aborted) resolve();
      else reject(Object.assign(new Error("PostgreSQL backup tool failed"), { exitCode: status }));
    });
  });
  return { child, done };
}

async function runTool(
  tool: string,
  args: string[],
  env: NodeJS.ProcessEnv | undefined,
  ownerLost: AbortSignal,
  output: number | "ignore" = "ignore",
) {
  await startTool(tool, args, env, ownerLost, ["ignore", output]).done;
}

const stockDatabase = z.object({ supported: z.boolean(), bytes: z.string().regex(/^[0-9]+$/) });
// Use the stock restore profile on the session that actually holds the native writer lock.
const stockReleaseDatabase = `
  select pg_catalog.pg_database_size(d.oid)::pg_catalog.text as bytes,
    pg_catalog.current_setting('server_version_num')::pg_catalog.int4
      operator(pg_catalog./) 10000 operator(pg_catalog.=) 18
    and d.datname operator(pg_catalog.=) 'broccoli'
    and d.datacl is null
    and session_user operator(pg_catalog.=) 'broccoli'
    and current_user operator(pg_catalog.=) session_user
    and exists (
      select 1 from pg_catalog.pg_locks l
      where l.locktype operator(pg_catalog.=) 'advisory'
        and l.database operator(pg_catalog.=) d.oid
        and l.pid operator(pg_catalog.=) pg_catalog.pg_backend_pid()
        and l.classid operator(pg_catalog.=) 4346447
        and l.objid operator(pg_catalog.=) 4999510
        and l.objsubid operator(pg_catalog.=) 2
        and l.mode operator(pg_catalog.=) 'ExclusiveLock' and l.granted
    )
    and exists (
      select 1 from pg_catalog.pg_roles r
      where r.oid operator(pg_catalog.=) d.datdba
        and r.rolname operator(pg_catalog.=) current_user
    )
    and exists (
      select 1 from pg_catalog.pg_namespace n
      join pg_catalog.pg_roles r on r.oid operator(pg_catalog.=) n.nspowner
      where n.nspname operator(pg_catalog.=) 'public'
        and r.rolname operator(pg_catalog.=) 'pg_database_owner'
        and array(
          select pg_catalog.jsonb_build_array(grantee, grantor, privilege_type, is_grantable)
          from pg_catalog.aclexplode(n.nspacl)
          order by grantee, privilege_type collate pg_catalog."C"
        ) operator(pg_catalog.=) array[
          pg_catalog.jsonb_build_array(0::pg_catalog.oid, n.nspowner, 'USAGE', false),
          pg_catalog.jsonb_build_array(n.nspowner, n.nspowner, 'CREATE', false),
          pg_catalog.jsonb_build_array(n.nspowner, n.nspowner, 'USAGE', false)
        ]
    )
    and array(
      select pg_catalog.jsonb_build_array(e.extname, e.extowner, n.nspname, e.extversion)
      from pg_catalog.pg_extension e
      join pg_catalog.pg_namespace n on n.oid operator(pg_catalog.=) e.extnamespace
      order by e.extname
    ) operator(pg_catalog.=) array[
      pg_catalog.jsonb_build_array('btree_gist', d.datdba, 'public', '1.8'),
      pg_catalog.jsonb_build_array('plpgsql', d.datdba, 'pg_catalog', '1.0')
    ]
    and pg_catalog.current_setting('search_path') operator(pg_catalog.=) '"$user", public'
    and not exists (
      select 1 from pg_catalog.pg_db_role_setting s
      where s.setdatabase operator(pg_catalog.=) d.oid
        or (s.setdatabase operator(pg_catalog.=) 0 and s.setrole operator(pg_catalog.=) d.datdba)
    )
    and not exists (select 1 from pg_catalog.pg_default_acl)
    as supported
  from pg_catalog.pg_database d
  where d.datname operator(pg_catalog.=) pg_catalog.current_database()
`;
