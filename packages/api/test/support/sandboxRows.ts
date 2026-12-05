import pg from "pg";

/** Opens a short-lived inspection connection, including when a later job must drop this database. */
export async function sandboxRows<Row extends pg.QueryResultRow = Record<string, unknown>>(
  databaseUrl: string,
  query: string,
  values: unknown[] = [],
): Promise<Row[]> {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    return (await client.query<Row>(query, values)).rows;
  } finally {
    await client.end();
  }
}
