import type { Readable, Writable } from "node:stream";

import { Client } from "pg";

import { LiveCopyFailure, type LiveCopier, type LiveCopyStep } from "../ports";
import { LIVE_COPY_SECRETS, SECRET_COLUMN } from "./liveCopySecrets";
import { PG_DUMP, PG_RESTORE } from "./postgresTools";
import { directPostgresEnvironment, startTool, toolIs18 } from "./stockReleasePreflight";

const FILE_BATCH = 5_000;
const IMAGE_BATCH = 100;
/** A tenth of a preview database's size limit, so avatars and logos rarely push a copy over it. */
const IMAGE_BYTES_CAP = 100 * 1024 ** 2;
const DUMP_ARGS = [
  "--no-password",
  "--format=custom",
  "--no-owner",
  "--no-acl",
  "--exclude-schema=pgboss",
  "--exclude-table-data=files",
];
const RESTORE_ARGS = [
  "--no-password",
  "--no-owner",
  "--no-acl",
  "--exit-on-error",
  "--single-transaction",
];

/**
 * Copies live's database as of one snapshot into an empty database, then removes everything in
 * `LIVE_COPY_SECRETS` and refuses to finish while another secret-looking column holds a value.
 * Undefined when live's connection cannot be used by the PostgreSQL client tools.
 * A failure carries its step and exit code only: tool output and SQL errors can hold live's rows.
 */
export function liveDatabaseCopy(
  liveUrl: string,
  { imageBytesCap = IMAGE_BYTES_CAP }: { imageBytesCap?: number } = {},
): LiveCopier | undefined {
  const liveEnv = directPostgresEnvironment(liveUrl);
  if (!liveEnv) return undefined;
  return async ({ targetUrl, signal }) => {
    const targetEnv = directPostgresEnvironment(targetUrl);
    const toolsReady = (await Promise.all([PG_DUMP, PG_RESTORE].map(toolIs18))).every(Boolean);
    if (!targetEnv || !toolsReady) throw new LiveCopyFailure("DUMP");
    const live = new Client({ connectionString: liveUrl });
    const target = new Client({ connectionString: targetUrl });
    // A force-dropped database ends an idle client with an error event; the copy fails by its step.
    live.on("error", () => undefined);
    target.on("error", () => undefined);
    const pipeSections = (sections: string[], snapshot: string, name: LiveCopyStep) =>
      step(name, () =>
        pipeDump(
          [...sections.map((section) => `--section=${section}`), `--snapshot=${snapshot}`],
          liveEnv,
          targetEnv,
          signal,
        ),
      );

    try {
      const snapshot = await step("DUMP", async () => {
        await live.connect();
        await live.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
        const { rows } = await live.query<{ id: string }>("SELECT pg_export_snapshot() AS id");
        await target.connect();
        return rows[0]!.id;
      });
      await pipeSections(["pre-data", "data"], snapshot, "DUMP");
      const imagesSkipped = await step("FILES", async () => {
        await copyFileRows(live, target);
        return copyImageBytes(live, target, imageBytesCap);
      });
      await pipeSections(["post-data"], snapshot, "POST_DATA");
      await live.query("COMMIT").catch(() => undefined);
      await step("SCRUB", () => scrub(target));
      await step("CHECK", () => refuseSecrets(target));
      const { rows } = await target.query<{ bytes: string }>(
        "SELECT pg_database_size(current_database()) AS bytes",
      );
      return { bytes: Number(rows[0]!.bytes), imagesSkipped };
    } finally {
      await Promise.all([live.end().catch(() => undefined), target.end().catch(() => undefined)]);
    }
  };
}

/** Runs one copy step; any failure becomes a fixed error carrying only the step and exit code. */
async function step<T>(name: LiveCopyStep, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof LiveCopyFailure) throw error;
    const exitCode = (error as { exitCode?: unknown }).exitCode;
    throw new LiveCopyFailure(name, typeof exitCode === "number" ? exitCode : null);
  }
}

/** Runs pg_dump with the given arguments into pg_restore, killing both when either fails. */
async function pipeDump(
  dumpArgs: string[],
  liveEnv: NodeJS.ProcessEnv,
  targetEnv: NodeJS.ProcessEnv,
  signal: AbortSignal,
) {
  const dump = startTool(PG_DUMP, [...DUMP_ARGS, ...dumpArgs], liveEnv, signal, ["ignore", "pipe"]);
  const restore = startTool(
    PG_RESTORE,
    [...RESTORE_ARGS, `--dbname=${targetEnv.PGDATABASE}`],
    targetEnv,
    signal,
    ["pipe", "ignore"],
  );
  (restore.child.stdin as Writable).on("error", () => undefined);
  (dump.child.stdout as Readable).pipe(restore.child.stdin as Writable);
  const outcomes = await Promise.allSettled([
    dump.done.catch((error: unknown) => {
      restore.child.kill("SIGKILL");
      throw error;
    }),
    restore.done.catch((error: unknown) => {
      dump.child.kill("SIGKILL");
      throw error;
    }),
  ]);
  const failed = outcomes.find((outcome) => outcome.status === "rejected");
  if (failed) throw failed.reason;
}

/** Copies each file's row without its bytes, read in the same snapshot as the dump. */
async function copyFileRows(live: Client, target: Client) {
  const { rows } = await live.query<{ id: string; mime_type: string; created_at: Date }>(
    "SELECT id, mime_type, created_at FROM files",
  );
  for (let from = 0; from < rows.length; from += FILE_BATCH) {
    const batch = rows.slice(from, from + FILE_BATCH);
    await target.query(
      "INSERT INTO files (id, content, mime_type, created_at) SELECT id, ''::bytea, mime_type, created_at FROM unnest($1::uuid[], $2::text[], $3::timestamptz[]) AS f(id, mime_type, created_at)",
      [batch.map((r) => r.id), batch.map((r) => r.mime_type), batch.map((r) => r.created_at)],
    );
  }
}

/**
 * Copies images' bytes, newest first, each that still fits under the cap, so avatars and logos show;
 * every other file keeps empty bytes. Returns the images skipped.
 */
async function copyImageBytes(live: Client, target: Client, cap: number): Promise<number> {
  const { rows } = await live.query<{ id: string; size: number }>(
    `SELECT id, octet_length(content) AS size FROM files
     WHERE mime_type LIKE 'image/%' ORDER BY created_at DESC, id`,
  );
  let room = cap;
  const ids: string[] = [];
  for (const { id, size } of rows) {
    if (size > room) continue;
    room -= size;
    ids.push(id);
  }
  for (let from = 0; from < ids.length; from += IMAGE_BATCH) {
    const batch = await live.query<{ id: string; content: Buffer }>(
      "SELECT id, content FROM files WHERE id = ANY($1::uuid[])",
      [ids.slice(from, from + IMAGE_BATCH)],
    );
    await target.query(
      "UPDATE files SET content = f.content FROM unnest($1::uuid[], $2::bytea[]) AS f(id, content) WHERE files.id = f.id",
      [batch.rows.map((r) => r.id), batch.rows.map((r) => r.content)],
    );
  }
  return rows.length - ids.length;
}

const escape = (id: string) => Client.prototype.escapeIdentifier(id);

async function scrub(target: Client) {
  const { deleteRows, nullColumns } = LIVE_COPY_SECRETS;
  await target.query("BEGIN");
  try {
    await target.query(`TRUNCATE ${deleteRows.map(escape).join(", ")}`);
    // One update per table: a table's checks may want its columns cleared together.
    const byTable = Map.groupBy(
      nullColumns.map((column) => column.split(".") as [string, string]),
      ([table]) => table,
    );
    for (const [table, columns] of byTable) {
      const clears = columns.map(([, name]) => `${escape(name)} = NULL`).join(", ");
      await target.query(`UPDATE ${escape(table)} SET ${clears}`);
    }
    await target.query("COMMIT");
  } catch (error) {
    await target.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}

/** Throws while any secret-looking column outside `allowed` holds a value. */
async function refuseSecrets(target: Client) {
  const { rows } = await target.query<{
    table_schema: string;
    table_name: string;
    column_name: string;
  }>(
    `SELECT c.table_schema, c.table_name, c.column_name FROM information_schema.columns c
     JOIN information_schema.tables t USING (table_schema, table_name)
     WHERE t.table_type = 'BASE TABLE' AND c.table_schema NOT IN ('pg_catalog', 'information_schema')`,
  );
  for (const { table_schema, table_name, column_name } of rows) {
    if (!SECRET_COLUMN.test(column_name)) continue;
    if (table_name + "." + column_name in LIVE_COPY_SECRETS.allowed) continue;
    const { rowCount } = await target.query(
      `SELECT 1 FROM ${escape(table_schema)}.${escape(table_name)} WHERE ${escape(column_name)} IS NOT NULL LIMIT 1`,
    );
    if (rowCount) throw new LiveCopyFailure("CHECK");
  }
}
