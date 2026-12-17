import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { expect, it, vi } from "vitest";

import { bigint, pgTable, text, uuid } from "../db";
import { PrincipalSecurityContext } from "../security";
import { countRecordGroups, listRecords } from "./index";

it("refuses to group by money before querying", async () => {
  const { query, source } = await jobSource();

  await expect(
    countRecordGroups(
      system,
      { field: "cost" },
      {
        ...source,
        fields: [{ name: "cost", label: "Cost", kind: "money" }],
        columns: {},
      },
    ),
  ).rejects.toThrow(/cost.*cannot be grouped/i);

  expect(query).not.toHaveBeenCalled();
});

it("refuses a money pair for a field declared as a number", async () => {
  const { source } = await jobSource();

  await expect(async () =>
    listRecords(
      system,
      { order: { field: "cost", direction: "ASC" } },
      {
        ...source,
        fields: [{ name: "cost", label: "Cost", kind: "number", sortable: true }],
        columns: { cost: jobs.estimate },
      },
    ),
  ).rejects.toThrow(/cost.*money columns/i);
});

const system = PrincipalSecurityContext.system();
const jobs = pgTable("test_jobs", {
  id: uuid("id").primaryKey(),
  title: text("title").notNull(),
  estimate: bigint("estimate", { mode: "bigint" }),
  costMinor: bigint("cost_minor", { mode: "bigint" }),
  costCurrency: text("cost_currency"),
});

async function jobSource() {
  const pool = new pg.Pool();
  await pool.end();
  const query = vi.spyOn(pool, "query");
  const source = {
    db: drizzle(pool),
    table: jobs,
    id: jobs.id,
    title: jobs.title,
    scope: { object: "employee" } as const,
    money: { cost: { minor: jobs.costMinor, currency: jobs.costCurrency } },
    toRecord: ({ id, title }: typeof jobs.$inferSelect) => ({ id, title, values: { title } }),
  };
  return { query, source };
}
