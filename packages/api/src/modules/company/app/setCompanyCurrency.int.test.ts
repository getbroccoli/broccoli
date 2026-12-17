import { ormOf, sql, type Orm } from "@getbroccoli/sdk/db";

import {
  ADMIN,
  companyService,
  createLogger,
  createRecordHistoryService,
  EMPLOYEE,
  expect,
  OWNER,
  SYSTEM,
  test,
} from "#test/support";

import { createCompanyService } from "./companyService";

test("starts a fresh workspace in pounds", async ({ orm }) => {
  expect(await companyService(orm).readCurrency(ADMIN)).toBe("GBP");
});

test.for([
  { name: "an admin", ctx: ADMIN },
  { name: "the owner", ctx: OWNER },
])("$name sets the company currency", async ({ ctx }, { orm }) => {
  const company = companyService(orm);

  await company.setCurrency(ctx, "EUR");

  expect(await company.readCurrency(ctx)).toBe("EUR");
});

test("Broccoli itself reads the company currency", async ({ orm }) => {
  const company = companyService(orm);
  await company.setCurrency(ADMIN, "JPY");

  expect(await company.readCurrency(SYSTEM)).toBe("JPY");
});

test("an employee reads the company currency", async ({ orm }) => {
  expect(await companyService(orm).readCurrency(EMPLOYEE)).toBe("GBP");
});

test("refuses an employee without changing the currency", async ({ orm }) => {
  const company = companyService(orm);

  await expect(company.setCurrency(EMPLOYEE, "EUR")).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only admins can do this.",
  });

  expect(await company.readCurrency(ADMIN)).toBe("GBP");
});

test("refuses an unknown currency without changing it", async ({ orm }) => {
  const company = companyService(orm);

  await expect(company.setCurrency(ADMIN, "ZZZ")).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "currency", code: "invalid" }],
  });

  expect(await company.readCurrency(ADMIN)).toBe("GBP");
});

test("keeps the currency change in the company's history", async ({ orm }) => {
  await companyService(orm).setCurrency(ADMIN, "EUR");

  const { edges } = await createRecordHistoryService().read(orm, "company", "company", {});
  expect(edges.map(({ node }) => node.changes)).toEqual([
    [{ field: "currency", oldValue: "GBP", newValue: "EUR" }],
  ]);
});

test("writes no history when the currency is unchanged", async ({ orm }) => {
  await companyService(orm).setCurrency(ADMIN, "GBP");

  const { edges } = await createRecordHistoryService().read(orm, "company", "company", {});
  expect(edges).toEqual([]);
});

test("chains the history of two currency changes made at the same time", async ({
  orm,
  transact,
}) => {
  const company = companyService(orm);
  const locked = Promise.withResolvers<void>();
  const holding = transact(async (tx) => {
    await ormOf(tx).execute(sql`select from company for update`);
    locked.resolve();
    await expectLockWaiters(orm, 2);
  });
  await locked.promise;

  await Promise.all([
    holding,
    company.setCurrency(ADMIN, "EUR"),
    company.setCurrency(ADMIN, "USD"),
  ]);

  const last = await company.readCurrency(ADMIN);
  const first = last === "EUR" ? "USD" : "EUR";
  const { edges } = await createRecordHistoryService().read(orm, "company", "company", {});
  const changes = edges.flatMap(({ node }) => node.changes);
  expect(changes).toHaveLength(2);
  expect(changes).toEqual(
    expect.arrayContaining([
      { field: "currency", oldValue: "GBP", newValue: first },
      { field: "currency", oldValue: first, newValue: last },
    ]),
  );
});

test("returns the currency each caller wrote even when a later change commits first", async ({
  orm,
  transact,
}) => {
  const eurCommitted = Promise.withResolvers<void>();
  const releaseEur = Promise.withResolvers<void>();
  const eurCaller = createCompanyService({
    orm,
    transact: async (work, options) => {
      const result = await transact(work, options);
      eurCommitted.resolve();
      await releaseEur.promise;
      return result;
    },
    logger: createLogger("silent"),
    brandLookup: () => Promise.resolve(null),
  });
  const usdCaller = companyService(orm);

  const eurWrite = eurCaller.setCurrency(ADMIN, "EUR");
  await eurCommitted.promise;
  const usdResponse = await usdCaller.setCurrency(ADMIN, "USD");
  releaseEur.resolve();
  const eurResponse = await eurWrite;

  expect(eurResponse.currency).toBe("EUR");
  expect(usdResponse.currency).toBe("USD");
  expect(await usdCaller.readCurrency(ADMIN)).toBe("USD");
});

/** Waits until `count` connections wait for a lock, whichever backend holds it. */
async function expectLockWaiters(orm: Orm, count: number) {
  await expect
    .poll(async () => {
      const { rows } = await orm.execute<{ waiters: number }>(sql`
        select count(*)::int as waiters from pg_stat_activity
         where datname = current_database() and wait_event_type = 'Lock'
      `);
      return rows[0]!.waiters;
    })
    .toBe(count);
}
