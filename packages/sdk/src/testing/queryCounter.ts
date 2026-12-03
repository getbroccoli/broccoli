import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";

import type { Orm } from "../db";

/** Counts the queries code runs, so a test can check that a bulk call's queries do not grow with its ids. */
export interface QueryCounter {
  /** A Drizzle instance on the same pool whose queries are counted; build the code under test with it. */
  orm: Orm;
  /** Runs `run` and returns its result with the number of queries it ran through `orm` above. */
  count<T>(run: () => Promise<T>): Promise<{ result: T; queries: number }>;
}

/** A query counter on `orm`'s connection pool. */
export function queryCounter(orm: Orm): QueryCounter {
  let queries = 0;
  // Every Orm the API makes is node-postgres Drizzle on a pool, which `Orm` does not name.
  const { $client } = orm as Orm & { $client: Pool };
  const counted = drizzle({ client: $client, logger: { logQuery: () => void queries++ } });
  return {
    orm: counted,
    async count(run) {
      queries = 0;
      const result = await run();
      return { result, queries };
    },
  };
}
