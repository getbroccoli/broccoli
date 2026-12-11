import { sql, type SQLWrapper } from "drizzle-orm";
import type { Orm, OrmTransaction, Tx } from "@getbroccoli/sdk/db";

import { readOnlySnapshot } from "./core/db";
import {
  encodePrepareSeed,
  MAX_PREPARE_SEED_BYTES,
  prepareSeedError,
  type LiveSettingsSeed,
  type PrepareSeed,
} from "./core/sandboxes";
import { prepareEmployeeSandboxImport, readEmployeeSandboxSeed } from "./modules/employees";

type ReadRows = <Row extends object>(query: {
  limit(size: number): PromiseLike<Row[]> & SQLWrapper;
}) => Promise<Row[]>;

// The ID alone is 36 characters plus JSON quotes in every projected row.
const MIN_SEED_ROW_BYTES = 38;
// The prepare child can use eight minutes of the ten-minute job.
const SOURCE_READ_TIMEOUT_MS = 60_000;
/** Keeps every insert's bind parameters well below Postgres's 65,535 limit. */
const INSERT_BATCH_SIZE = 1000;

/** The Time off part selected statically by release composition. */
export interface TimeOffSeedPart {
  read(tx: OrmTransaction, read: ReadRows): Promise<Record<string, unknown>>;
  prepareImport(
    input: unknown,
    termsIds: ReadonlySet<string>,
  ): (tx: Tx, insert: typeof insertRows) => Promise<void>;
}

/** Writes the seed's settings inside the caller's transaction. */
export type SettingsImport = (tx: Tx) => Promise<void>;

/** Reads one committed view of all of the release's allowed settings, then releases the pool connection. */
export function createLiveSettingsExporter(orm: Orm, timeOff?: TimeOffSeedPart) {
  return async (): Promise<LiveSettingsSeed> => {
    const deadline = performance.now() + SOURCE_READ_TIMEOUT_MS;
    try {
      return await readOnlySnapshot(
        orm,
        AbortSignal.timeout(SOURCE_READ_TIMEOUT_MS),
        async (tx) => {
          const read = boundedRead(tx, deadline);
          const employees = await readEmployeeSandboxSeed(tx, read);
          const seed: LiveSettingsSeed = {
            startingData: "LIVE_SETTINGS_WITH_DEMO_PEOPLE",
            employees,
            ...(timeOff && { timeOff: await timeOff.read(tx, read) }),
          };
          prepareSettingsImport(seed, timeOff);
          encodePrepareSeed(seed);
          remainingSourceTime(deadline);
          return seed;
        },
      );
    } catch (error) {
      const code = error instanceof Error && "code" in error ? error.code : undefined;
      throw prepareSeedError(
        code === "SEED_TOO_LARGE" || code === "INVALID_SEED" ? code : "SEED_SOURCE_FAILED",
      );
    }
  };
}

/** Parses both registered parts before the destination is opened. */
export function prepareSettingsImport(
  seed: PrepareSeed,
  timeOff?: TimeOffSeedPart,
): SettingsImport | undefined {
  if (seed.startingData === "DEMO_DATA" || seed.startingData === "FULL_SNAPSHOT") return undefined;
  try {
    if (
      seed.startingData !== "LIVE_SETTINGS_WITH_DEMO_PEOPLE" ||
      (seed.timeOff === undefined) !== (timeOff === undefined)
    ) {
      throw prepareSeedError("INVALID_SEED");
    }
    const employees = prepareEmployeeSandboxImport(seed.employees);
    const importTimeOff = timeOff?.prepareImport(seed.timeOff, employees.termsIds);
    return async (tx: Tx) => {
      await employees.apply(tx, insertRows);
      await importTimeOff?.(tx, insertRows);
    };
  } catch {
    throw prepareSeedError("INVALID_SEED");
  }
}

function boundedRead(tx: OrmTransaction, deadline: number): ReadRows {
  // Statement cancellation lets the shared pool reuse its connection after rollback.
  const limitStatement = () =>
    tx.execute(
      sql`select set_config('statement_timeout', ${String(remainingSourceTime(deadline))}, true)`,
    );
  let remaining = MAX_PREPARE_SEED_BYTES;
  return async (query) => {
    const limit = Math.floor(remaining / MIN_SEED_ROW_BYTES) + 1;
    const projected = query.limit(limit);
    await limitStatement();
    // The projected values alone give a lower bound before rows cross the pool boundary.
    // Drizzle keeps numeric columns as strings; their JSON quotes and all field names add bytes.
    const { rows } = await tx.execute<{ bytes: string }>(sql`
      select coalesce(sum(octet_length(value::text)), 0)::text as bytes
      from (${projected}) as seed_row
      cross join lateral json_each(row_to_json(seed_row))
    `);
    if (Number(rows[0]!.bytes) > remaining) throw prepareSeedError("SEED_TOO_LARGE");
    await limitStatement();
    const selected = await projected;
    remaining -= Buffer.byteLength(JSON.stringify(selected));
    if (remaining < 0 || selected.length === limit) throw prepareSeedError("SEED_TOO_LARGE");
    return selected;
  };
}

function remainingSourceTime(deadline: number): number {
  const remaining = Math.ceil(deadline - performance.now());
  if (remaining <= 0) throw prepareSeedError("SEED_SOURCE_FAILED");
  return remaining;
}

async function insertRows<Row>(
  rows: readonly Row[],
  insert: (batch: Row[]) => PromiseLike<unknown>,
) {
  for (let first = 0; first < rows.length; first += INSERT_BATCH_SIZE) {
    await insert(rows.slice(first, first + INSERT_BATCH_SIZE));
  }
}
