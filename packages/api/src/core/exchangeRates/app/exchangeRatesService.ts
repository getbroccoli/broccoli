import type { Logger } from "@getbroccoli/sdk";
import { type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { ExchangeRate, ExchangeRates } from "@getbroccoli/sdk/exchangeRates";
import type { JobHandlers, JobName } from "@getbroccoli/sdk/jobs";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { sql } from "drizzle-orm";

import { exchangeRates } from "../db";
import { parseEcbHistory, type ParsedEuroRate, rateFor as rateFromRows } from "../domain";

/** What `exchangeRates.fetchDaily` carries. The schedule sends an empty payload. */
export type FetchDailyRatesJob = Record<never, never>;

/** The exchange-rate handle and the jobs that fill it. */
export interface ExchangeRatesService extends ExchangeRates {
  jobs: JobHandlers;
}

/** What the exchange-rate service needs. `fetchDailyRates` is the ECB history, or a test double. */
export interface ExchangeRatesDependencies {
  orm: Orm;
  logger: Logger;
  /** Null where the ECB is out of reach, as in a sandbox: no job fetches then. */
  ecbHistoryUrl: string | null;
  fetchDailyRates: (url: URL) => Promise<Buffer | null>;
}

/** Reads stored euro rates and stores new days from the European Central Bank. Never updates a stored day. */
export function createExchangeRatesService(
  dependencies: ExchangeRatesDependencies,
): ExchangeRatesService {
  const { orm, ecbHistoryUrl } = dependencies;
  return {
    rateFor: (tx, input) => readRate(tx, input),
    available: async (ctx) => {
      requireSignedIn(ctx);
      return tableHasRates(orm);
    },
    jobs: ecbHistoryUrl === null ? {} : fetchJobs(dependencies, new URL(ecbHistoryUrl)),
  };
}

const FETCH_DAILY = "exchangeRates.fetchDaily" as const;
const FILL_EMPTY = "exchangeRates.fillEmpty" as const;

function fetchJobs(dependencies: ExchangeRatesDependencies, ecbHistory: URL): JobHandlers {
  const { orm, logger } = dependencies;
  return {
    [FETCH_DAILY]: {
      run: () => fetchAndStore(dependencies, ecbHistory, FETCH_DAILY),
      onFailed: () => logFailedFetch(logger, FETCH_DAILY),
      schedule: { cron: "0 17 * * 1-5", timeZone: "Europe/London", payload: {} },
    },
    // A new schedule does not run at start, so a fresh install would wait for the next weekday evening.
    [FILL_EMPTY]: {
      run: async () => {
        if (await tableHasRates(orm)) return;
        await fetchAndStore(dependencies, ecbHistory, FILL_EMPTY);
      },
      onFailed: () => logFailedFetch(logger, FILL_EMPTY),
      schedule: { cron: "*/5 * * * *", timeZone: "Europe/London", payload: {} },
    },
  };
}

async function fetchAndStore(
  { orm, logger, fetchDailyRates }: ExchangeRatesDependencies,
  ecbHistory: URL,
  jobName: JobName,
): Promise<void> {
  const body = await fetchDailyRates(ecbHistory);
  if (!body) throw new Error("ECB history is missing");
  const dayCount = await storeNewDays(orm, parseEcbHistory(body.toString("utf8")));
  logFetch(logger, jobName, dayCount === 0 ? "unchanged" : "stored", dayCount);
}

/** Stores the days after the newest stored one, and returns how many. */
function storeNewDays(orm: Orm, parsed: readonly ParsedEuroRate[]): Promise<number> {
  return orm.transaction(async (tx) => {
    // Two jobs that both read "no days yet" would mix their answers in one day, and no day is ever corrected.
    await tx.execute(sql`lock table ${exchangeRates} in share row exclusive mode`);
    const newest = await newestDate(tx);
    const fresh = newest === null ? parsed : parsed.filter((row) => row.date > newest);
    if (fresh.length === 0) return 0;
    const stored = await tx
      .insert(exchangeRates)
      .values(fresh.map((row) => ({ currency: row.currency, date: row.date, perEur: row.perEur })))
      .onConflictDoNothing()
      .returning({ date: exchangeRates.date });
    return new Set(stored.map((row) => row.date)).size;
  });
}

async function readRate(
  tx: Tx,
  input: { from: string; to: string; on: string },
): Promise<ExchangeRate | null> {
  return rateFromRows(await readRows(tx), input);
}

async function readRows(db: Orm | Tx): Promise<ParsedEuroRate[]> {
  const { rows } = await ormOf(db).execute<{ currency: string; date: string; per_eur: string }>(
    sql`select currency, date::text as date, per_eur::text as per_eur from exchange_rates`,
  );
  return rows.map((row) => ({ currency: row.currency, date: row.date, perEur: row.per_eur }));
}

async function newestDate(orm: Orm): Promise<string | null> {
  const { rows } = await orm.execute<{ date: string | null }>(
    sql`select max(date)::text as date from exchange_rates`,
  );
  return rows[0]?.date ?? null;
}

async function tableHasRates(orm: Orm): Promise<boolean> {
  const { rows } = await orm.execute(sql`select 1 from exchange_rates limit 1`);
  return rows.length > 0;
}

function requireSignedIn(ctx: SecurityContext): void {
  if (!ctx.user && !ctx.isSystem) ctx.requireSystem();
}

function logFailedFetch(logger: Logger, jobName: JobName): Promise<void> {
  logFetch(logger, jobName, "failed", 0);
  return Promise.resolve();
}

const FETCH_MESSAGES = {
  stored: "Stored new exchange rates",
  unchanged: "No new exchange rates to store",
  failed: "Exchange rates not fetched: every attempt failed",
};

function logFetch(
  logger: Logger,
  jobName: JobName,
  outcome: keyof typeof FETCH_MESSAGES,
  dayCount: number,
): void {
  logger.info({ jobName, outcome, dayCount }, FETCH_MESSAGES[outcome]);
}
