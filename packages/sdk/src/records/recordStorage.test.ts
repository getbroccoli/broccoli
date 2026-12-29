import { integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { expectTypeOf, it } from "vitest";

import { recordStorage, type RecordStorage } from "./index";

it("takes a money field's minor and currency columns from its table", () => {
  expectTypeOf(() =>
    recordStorage({
      table: jobs,
      id: jobs.id,
      columns: { title: jobs.title },
      money: { cost: { minor: jobs.costMinor, currency: jobs.costCurrency } },
    }),
  ).returns.toExtend<RecordStorage>();
});

it("refuses a money column of another table", () => {
  expectTypeOf(() => {
    recordStorage({
      table: jobs,
      id: jobs.id,
      columns: {},
      // @ts-expect-error The minor column must belong to jobs.
      money: { cost: { minor: trucks.costMinor, currency: jobs.costCurrency } },
    });
    recordStorage({
      table: jobs,
      id: jobs.id,
      columns: {},
      // @ts-expect-error The currency column must belong to jobs.
      money: { cost: { minor: jobs.costMinor, currency: trucks.costCurrency } },
    });
    // @ts-expect-error A plain field's column must still belong to jobs.
    recordStorage({ table: jobs, id: jobs.id, columns: { title: trucks.title } });
  }).returns.toEqualTypeOf<void>();
});

const jobs = pgTable("test_jobs", {
  id: uuid("id").primaryKey(),
  title: text("title").notNull(),
  costMinor: integer("cost_minor"),
  costCurrency: text("cost_currency"),
});

const trucks = pgTable("test_trucks", {
  id: uuid("id").primaryKey(),
  title: text("title").notNull(),
  costMinor: integer("cost_minor"),
  costCurrency: text("cost_currency"),
});
