import type { Logger } from "@getbroccoli/sdk";
import { type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { ExchangeRate, ExchangeRates } from "@getbroccoli/sdk/exchangeRates";
import type { JobHandlers } from "@getbroccoli/sdk/jobs";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { sql } from "drizzle-orm";

import { exchangeRates } from "../db";
import { parseEcbHistory, type ParsedEuroRate, rateFor as rateFromRows } from "../domain";

/** What `exchangeRates.fetchDaily` carries. The schedule sends an empty payload. */
export type FetchDailyRatesJob = Record<never, never>;

declare module "@getbroccoli/sdk/jobs" {
  interface Jobs {
    "exchangeRates.fetchDaily": FetchDailyRatesJob;
  }
}

const JOB = "exchangeRates.fetchDaily" as const;
const ECB_HISTORY = new URL("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml");

/** The exchange-rate handle and the job that fills it. */
export interface ExchangeRatesService extends ExchangeRates {
  jobs: JobHandlers;
}

/** What the exchange-rate service needs. `fetchDailyRates` is the ECB history, or a test double. */
export interface ExchangeRatesDependencies {
  orm: Orm;
  logger: Logger;
  fetchDailyRates: (url: URL) => Promise<Buffer | null>;
}

/** Reads stored euro rates and stores new days from the European Central Bank. Never updates a stored day. */
export function createExchangeRatesService({
  orm,
  logger,
  fetchDailyRates,
}: ExchangeRatesDependencies): ExchangeRatesService {
  return {
    rateFor: (tx, input) => readRate(tx, input),
    available: async (ctx) => {
      requireSignedIn(ctx);
      return tableHasRates(orm);
    },
    jobs: {
      [JOB]: {
        run: () => fetchAndStore({ orm, logger, fetchDailyRates }),
        onFailed: () => {
          logFetch(logger, "failed", 0);
          return Promise.resolve();
        },
        schedule: { cron: "0 17 * * 1-5", timeZone: "Europe/London", payload: {} },
      },
    },
  };
}

async function fetchAndStore({
  orm,
  logger,
  fetchDailyRates,
}: ExchangeRatesDependencies): Promise<void> {
  const body = await fetchDailyRates(ECB_HISTORY);
  if (!body) throw new Error("ECB history is missing");
  const dayCount = await storeNewDays(orm, parseEcbHistory(body.toString("utf8")));
  logFetch(logger, dayCount === 0 ? "unchanged" : "stored", dayCount);
}

async function storeNewDays(orm: Orm, parsed: readonly ParsedEuroRate[]): Promise<number> {
  const newest = await newestDate(orm);
  const fresh = newest === null ? parsed : parsed.filter((row) => row.date > newest);
  if (fresh.length === 0) return 0;
  await orm
    .insert(exchangeRates)
    .values(fresh.map((row) => ({ currency: row.currency, date: row.date, perEur: row.perEur })))
    .onConflictDoNothing();
  return new Set(fresh.map((row) => row.date)).size;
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

function logFetch(
  logger: Logger,
  outcome: "stored" | "unchanged" | "failed",
  dayCount: number,
): void {
  logger.info({ jobName: JOB, outcome, dayCount }, "Fetched exchange rates");
}
