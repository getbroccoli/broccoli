import type { Orm } from "@getbroccoli/sdk/db";
import { sql } from "drizzle-orm";

import { createLogger, EMPLOYEE, expect, test } from "#test/support";

import { createExchangeRatesService } from "./app";

const ECB_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml";

const FIXTURE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
<Cube>
<Cube time="2026-12-09">
<Cube currency="USD" rate="1.0800000000"/>
<Cube currency="GBP" rate="0.8700000000"/>
<Cube currency="JPY" rate="163.2500000000"/>
<Cube currency="EUR" rate="1"/>
<Cube currency="XXX" rate="1.5"/>
<Cube currency="USD" rate="0"/>
<Cube currency="CHF" rate="-1"/>
</Cube>
<Cube time="2026-12-08">
<Cube currency="USD" rate="1.0500000000"/>
<Cube currency="GBP" rate="0.8624000000"/>
<Cube currency="JPY" rate="160.0000000000"/>
</Cube>
</Cube>
</gesmes:Envelope>`;

const EXPECTED_ROWS = [
  { currency: "GBP", date: "2026-12-08", per_eur: "0.8624000000" },
  { currency: "GBP", date: "2026-12-09", per_eur: "0.8700000000" },
  { currency: "JPY", date: "2026-12-08", per_eur: "160.0000000000" },
  { currency: "JPY", date: "2026-12-09", per_eur: "163.2500000000" },
  { currency: "USD", date: "2026-12-08", per_eur: "1.0500000000" },
  { currency: "USD", date: "2026-12-09", per_eur: "1.0800000000" },
];

test("schedules the daily ECB fetch for weekday evenings in London", ({ orm }) => {
  const service = exchangeRatesService(orm);

  expect(service.jobs["exchangeRates.fetchDaily"]?.schedule).toEqual({
    cron: "0 17 * * 1-5",
    timeZone: "Europe/London",
    payload: {},
  });
});

test("says exchange rates are unavailable while the table is empty", async ({ orm }) => {
  const service = exchangeRatesService(orm);

  expect(await service.available(EMPLOYEE)).toBe(false);
});

test("stores only valid USD, GBP and JPY rows for both days from the ECB history", async ({
  orm,
}) => {
  const fetched: string[] = [];
  const service = exchangeRatesService(orm, (url) => {
    fetched.push(url.toString());
    return Promise.resolve(Buffer.from(FIXTURE_XML));
  });

  await service.jobs["exchangeRates.fetchDaily"]!.run({});

  expect(await readRates(orm)).toEqual(EXPECTED_ROWS);
  expect(fetched).toEqual([ECB_URL]);
  expect(await service.available(EMPLOYEE)).toBe(true);
});

test("reads the ECB cross rate for euros into pounds", async ({ orm, transact }) => {
  const service = exchangeRatesService(orm);
  await service.jobs["exchangeRates.fetchDaily"]!.run({});

  const rate = await transact((tx) =>
    service.rateFor(tx, { from: "EUR", to: "GBP", on: "2026-12-08" }),
  );

  expect(rate).toEqual({ rate: "0.8624000000", rateDate: "2026-12-08" });
});

test("a second run of the same fixture adds nothing and changes no rate", async ({ orm }) => {
  const service = exchangeRatesService(orm);
  await service.jobs["exchangeRates.fetchDaily"]!.run({});
  const first = await readRates(orm);

  await service.jobs["exchangeRates.fetchDaily"]!.run({});

  expect(first).toEqual(EXPECTED_ROWS);
  expect(await readRates(orm)).toEqual(first);
});

test("leaves the table alone and rejects when the fetch throws", async ({ orm }) => {
  await orm.execute(
    sql`insert into exchange_rates (currency, date, per_eur) values ('GBP', '2026-12-08', '0.5000000000')`,
  );
  const service = exchangeRatesService(orm, () => Promise.reject(new Error("offline")));

  await expect(service.jobs["exchangeRates.fetchDaily"]!.run({})).rejects.toThrow();
  expect(await readRates(orm)).toEqual([
    { currency: "GBP", date: "2026-12-08", per_eur: "0.5000000000" },
  ]);
});

test("does not throw when the daily exchange rate job reports a failure", async ({ orm }) => {
  const service = exchangeRatesService(orm);

  await expect(service.jobs["exchangeRates.fetchDaily"]!.onFailed({})).resolves.toBeUndefined();
});

test("fills a missing day after the newest stored day from the full history", async ({ orm }) => {
  await orm.execute(
    sql`insert into exchange_rates (currency, date, per_eur) values ('GBP', '2026-12-08', '0.8624000000')`,
  );
  const service = exchangeRatesService(orm);

  await service.jobs["exchangeRates.fetchDaily"]!.run({});

  expect((await readRates(orm)).filter(({ currency }) => currency === "GBP")).toEqual([
    { currency: "GBP", date: "2026-12-08", per_eur: "0.8624000000" },
    { currency: "GBP", date: "2026-12-09", per_eur: "0.8700000000" },
  ]);
});

test("keeps an existing day's rate when the fetched history disagrees", async ({ orm }) => {
  await orm.execute(
    sql`insert into exchange_rates (currency, date, per_eur) values ('GBP', '2026-12-08', '0.5000000000')`,
  );
  const service = exchangeRatesService(orm);

  await service.jobs["exchangeRates.fetchDaily"]!.run({});

  expect((await readRates(orm)).filter(({ currency }) => currency === "GBP")).toEqual([
    { currency: "GBP", date: "2026-12-08", per_eur: "0.5000000000" },
    { currency: "GBP", date: "2026-12-09", per_eur: "0.8700000000" },
  ]);
});

type FetchDailyRates = (url: URL) => Promise<Buffer | null>;

function exchangeRatesService(
  orm: Orm,
  fetchDailyRates: FetchDailyRates = () => Promise.resolve(Buffer.from(FIXTURE_XML)),
) {
  return createExchangeRatesService({
    orm,
    logger: createLogger("silent"),
    fetchDailyRates,
  });
}

async function readRates(orm: Orm) {
  const { rows } = await orm.execute<{ currency: string; date: string; per_eur: string }>(
    sql`select currency, date::text as date, per_eur::text as per_eur from exchange_rates order by currency, date`,
  );
  return rows;
}
