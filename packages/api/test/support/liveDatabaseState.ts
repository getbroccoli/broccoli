import { spawn } from "node:child_process";
import pg from "pg";
import { onTestFinished } from "vitest";
import { sql, type Orm } from "@broccoli/sdk/db";

import { moduleBuildsRepository } from "../../src/core/sandboxes/db";

/** Every schema, relation, extension, sequence and table checksum, except the release ledger. */
export async function liveState(orm: Orm) {
  const { rows: relations } = await orm.execute<{ schema: string; name: string; kind: string }>(sql`
    select n.nspname as schema, c.relname as name, c.relkind::text as kind
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg\_toast%'
    order by 1, 2`);
  const { rows: extensions } = await orm.execute(sql`
    select e.extname, e.extversion, n.nspname
    from pg_catalog.pg_extension e join pg_catalog.pg_namespace n on n.oid = e.extnamespace
    order by 1`);
  const contents: Record<string, unknown> = {};
  for (const { schema, name, kind } of relations) {
    if (name === "module_builds" || !["r", "S"].includes(kind)) continue;
    const relation = sql`${sql.identifier(schema)}.${sql.identifier(name)}`;
    const { rows } = await orm.execute(
      kind === "S"
        ? sql`select last_value::text, is_called from ${relation}`
        : sql`select pg_catalog.md5(coalesce(string_agg(t::text, ',' order by t::text), '')) as sum
              from ${relation} t`,
    );
    contents[`${schema}.${name}`] = rows[0];
  }
  return { relations, extensions, contents };
}

/** The live state with the release ledger, for starts that must change nothing. */
export async function snapshot(orm: Orm) {
  const ledger = await moduleBuildsRepository(orm).approvals(10);
  return { ...(await liveState(orm)), ledger };
}

export async function tableExists(orm: Orm, name: string) {
  const { rows } = await orm.execute<{ found: boolean }>(
    sql`select pg_catalog.to_regclass(${"public." + name}) is not null as found`,
  );
  return rows[0]!.found;
}

export async function holdTableLock(databaseUrl: string, table: string) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  await client.query(`begin; lock table public.${table} in access share mode`);
  let released = false;
  const release = async () => {
    if (released) return;
    released = true;
    await client.query("rollback");
    await client.end();
  };
  onTestFinished(release);
  return { release };
}

/** Dumps the database in pg_dump's custom format to an open file, as a release backup does. */
export function pgDump(databaseUrl: string, fd: number) {
  const url = new URL(databaseUrl);
  return new Promise<void>((resolve, reject) => {
    const child = spawn(
      "/usr/lib/postgresql/18/bin/pg_dump",
      ["--no-password", "--format=custom"],
      {
        env: {
          PGHOST: url.hostname,
          PGPORT: url.port,
          PGUSER: decodeURIComponent(url.username),
          PGPASSWORD: decodeURIComponent(url.password),
          PGDATABASE: url.pathname.slice(1),
        },
        stdio: ["ignore", fd, "inherit"],
      },
    );
    child.once("error", reject);
    child.once("close", (status) =>
      status === 0 ? resolve() : reject(new Error("pg_dump failed")),
    );
  });
}

/** Column defaults and generated expressions of a table, as PostgreSQL prints them. */
export async function columnDefaults(orm: Orm, table: string) {
  const { rows } = await orm.execute(sql`
    select pg_catalog.pg_get_expr(adbin, adrelid) as expression from pg_catalog.pg_attrdef
    where adrelid = pg_catalog.to_regclass(${table}) order by adnum`);
  return rows;
}

/** The psql restore sessions on this database, or only those waiting for a lock. */
export async function restoreSessions(orm: Orm, waitingOnLock = false) {
  const { rows } = await orm.execute(sql`
    select 1 from pg_catalog.pg_stat_activity
    where datname = pg_catalog.current_database() and application_name = 'psql'
      and (not ${waitingOnLock} or wait_event_type = 'Lock')`);
  return rows.length;
}
