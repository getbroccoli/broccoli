import { sql, type SQLWrapper } from "drizzle-orm";
import type { Orm, OrmTransaction, Tx } from "@broccoli/sdk/db";

import {
  encodePrepareSeed,
  MAX_PREPARE_SEED_BYTES,
  prepareSeedError,
  type LiveSettingsSeed,
  type PrepareSeed,
} from "./core/sandboxes";
import {
  importEmployeeSandboxSeed,
  parseEmployeeSandboxSeed,
  readEmployeeSandboxSeed,
} from "./modules/employees";

type ReadRows = <Row extends object>(query: PromiseLike<Row[]> & SQLWrapper) => Promise<Row[]>;

/** The Time off part selected statically by release composition. */
interface TimeOffSeedPart {
  read(tx: OrmTransaction, read: ReadRows): Promise<Record<string, unknown>>;
  prepareImport(
    input: unknown,
    termsIds: ReadonlySet<string>,
  ): (tx: Tx, insert: typeof insertRows) => Promise<void>;
}

/** Reads one committed view of all of the release's allowed settings, then releases the pool connection. */
export function createLiveSettingsExporter(orm: Orm, timeOff?: TimeOffSeedPart) {
  return async (): Promise<LiveSettingsSeed> => {
    try {
      return await orm.transaction(
        async (tx) => {
          // The prepare child may use eight of the job's ten minutes.
          await tx.execute(sql`set local transaction_timeout = '60s'`);
          const read = boundedRead(tx);
          const employees = await readEmployeeSandboxSeed(tx, read);
          const seed: LiveSettingsSeed = {
            startingData: "LIVE_SETTINGS_WITH_DEMO_PEOPLE",
            employees,
            ...(timeOff && { timeOff: await timeOff.read(tx, read) }),
          };
          prepareSettingsImport(seed, timeOff);
          encodePrepareSeed(seed);
          return seed;
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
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
export function prepareSettingsImport(seed: PrepareSeed, timeOff?: TimeOffSeedPart) {
  if (seed.startingData === "DEMO_DATA") return undefined;
  try {
    if (
      seed.startingData !== "LIVE_SETTINGS_WITH_DEMO_PEOPLE" ||
      (seed.timeOff === undefined) !== (timeOff === undefined)
    ) {
      throw prepareSeedError("INVALID_SEED");
    }
    const employees = parseEmployeeSandboxSeed(seed.employees);
    const termsIds = new Set(employees.terms.map(({ id }) => id));
    const importTimeOff = timeOff?.prepareImport(seed.timeOff, termsIds);
    return async (tx: Tx) => {
      await importEmployeeSandboxSeed(tx, employees, insertRows);
      await importTimeOff?.(tx, insertRows);
    };
  } catch {
    throw prepareSeedError("INVALID_SEED");
  }
}

function boundedRead(tx: OrmTransaction): ReadRows {
  let remaining = MAX_PREPARE_SEED_BYTES;
  return async (query) => {
    // The projected values alone give a lower bound before rows cross the pool boundary.
    // Drizzle keeps numeric columns as strings; their JSON quotes and all field names add bytes.
    const { rows } = await tx.execute<{ bytes: string }>(sql`
      select coalesce(sum(octet_length(value::text)), 0)::text as bytes
      from (${query}) as seed_row
      cross join lateral json_each(row_to_json(seed_row))
    `);
    if (Number(rows[0]!.bytes) > remaining) throw prepareSeedError("SEED_TOO_LARGE");
    const selected = await query;
    remaining -= Buffer.byteLength(JSON.stringify(selected));
    if (remaining < 0) throw prepareSeedError("SEED_TOO_LARGE");
    return selected;
  };
}

async function insertRows<Row>(
  rows: readonly Row[],
  insert: (batch: Row[]) => PromiseLike<unknown>,
) {
  // Keep each statement below Postgres's bind parameter limit.
  const batchSize = 1000;
  for (let first = 0; first < rows.length; first += batchSize) {
    await insert(rows.slice(first, first + batchSize));
  }
}
