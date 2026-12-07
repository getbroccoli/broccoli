import pg from "pg";
import { expect } from "vitest";

const lockTable = {
  custom_field_definitions: "lock table custom_field_definitions in exclusive mode",
  sandbox_runs: "lock table sandbox_runs in access exclusive mode",
  locations: "lock table locations in share mode",
};

export async function holdStartupTable(databaseUrl: string, table: keyof typeof lockTable) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query("begin");
    await client.query(lockTable[table]);
  } catch (error) {
    await client.end();
    throw error;
  }
  let released: Promise<void> | undefined;
  return {
    release: () => (released ??= client.end()),
    async waitingPid(except?: number) {
      let pid: number | undefined;
      await expect
        .poll(
          async () => {
            const { rows } = await client.query<{ pid: number }>(
              `
          select pid from pg_locks where database=(select oid from pg_database where datname=current_database())
            and relation=$1::regclass and not granted and pid is distinct from $2::int
            and pg_backend_pid()=any(pg_blocking_pids(pid))`,
              [table, except ?? null],
            );
            pid = rows[0]?.pid;
            return pid;
          },
          { timeout: 10_000, interval: 20 },
        )
        .toBeTypeOf("number");
      return pid!;
    },
  };
}
