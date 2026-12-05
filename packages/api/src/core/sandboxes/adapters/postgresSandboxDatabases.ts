import { readFile } from "node:fs/promises";

import pg from "pg";
import { ApplicationError } from "@broccoli/sdk";

import { sandboxDatabaseName } from "../domain";
import type { SandboxDatabases } from "../ports";

/** Where self-hosted Compose runs the sandbox server: the `postgres-sandbox` service. */
const SELF_HOSTED_SANDBOX_SERVER = { host: "postgres-sandbox", port: 5432 } as const;

/** The admin login the sandbox server's entrypoint generates, mounted read-only into live. */
const SELF_HOSTED_ADMIN_PASSWORD_FILE = "/run/broccoli/sandbox-postgres/admin-password";

/** The sandbox server's built-in superuser. */
const SELF_HOSTED_ADMIN_USER = "postgres";

/** Few connections per sandbox: one child and its job runner need only a handful. */
const ROLE_CONNECTION_LIMIT = 10;

/** Admin work on the maintenance database: databases always target `postgres`, never a sandbox's. */
export function createPostgresSandboxDatabases({
  server,
  admin,
}: {
  server: { host: string; port: number };
  /** The admin login, read when first needed. */
  admin: () => Promise<{ user: string; password?: string }>;
}): SandboxDatabases {
  const asAdmin = async <T>(work: (client: pg.Client) => Promise<T>): Promise<T> => {
    const client = new pg.Client({ ...server, ...(await readAdmin(admin)), database: "postgres" });
    client.on("error", () => {});
    await client.connect();
    try {
      return await work(client);
    } finally {
      await client.end();
    }
  };

  return {
    create: (sandboxId, password) =>
      asAdmin(async (client) => {
        const name = sandboxDatabaseName(sandboxId);
        // Checked first: Postgres logs a failed statement's text, and this one holds the password.
        const role = await client.query("select 1 from pg_roles where rolname = $1", [name]);
        if (role.rowCount === 0) {
          await client.query(createRole(name, password));
        }
        await ignoreCode(DUPLICATE_DATABASE, () =>
          client.query(`create database ${quoted(name)} owner ${quoted(name)}`),
        );
        await client.query(`revoke connect, temporary on database ${quoted(name)} from public`);
        await client.query(`grant connect on database ${quoted(name)} to ${quoted(name)}`);
        // Every database, the maintenance one included, so a role reaches only its own.
        await client.query("revoke connect on database postgres from public");
        await client.query("revoke connect on database template1 from public");
      }),
    allowLogin: (sandboxId, password) =>
      asAdmin(async (client) => {
        const name = sandboxDatabaseName(sandboxId);
        await client.query(
          `alter role ${quoted(name)} login password ${client.escapeLiteral(password)}`,
        );
      }),
    endLogin: (sandboxId) =>
      asAdmin(async (client) => {
        const name = sandboxDatabaseName(sandboxId);
        await ignoreCode(UNDEFINED_OBJECT, () =>
          client.query(`alter role ${quoted(name)} nologin`),
        );
        await client.query(
          "select pg_terminate_backend(pid) from pg_stat_activity where usename = $1",
          [name],
        );
      }),
    drop: (sandboxId) =>
      asAdmin(async (client) => {
        const name = sandboxDatabaseName(sandboxId);
        await client.query(`drop database if exists ${quoted(name)} with (force)`);
        await client.query(`drop role if exists ${quoted(name)}`);
      }),
    roleUrl: (sandboxId, password) => {
      const name = sandboxDatabaseName(sandboxId);
      const url = new URL(`postgres://${server.host}:${server.port}/${name}`);
      url.username = name;
      url.password = password;
      return url.href;
    },
  };
}

/** The self-hosted sandbox server of the Compose topology; nothing else configures it. */
export function selfHostedSandboxDatabases(): SandboxDatabases {
  return createPostgresSandboxDatabases({
    server: SELF_HOSTED_SANDBOX_SERVER,
    admin: async () => ({
      user: SELF_HOSTED_ADMIN_USER,
      password: (await readFile(SELF_HOSTED_ADMIN_PASSWORD_FILE, "utf8")).trim(),
    }),
  });
}

/** Postgres error codes a retried step meets when an earlier attempt already got that far. */
const DUPLICATE_DATABASE = "42P04";
const UNDEFINED_OBJECT = "42704";

function createRole(name: string, password: string): string {
  return (
    `create role ${quoted(name)} login password ${pg.escapeLiteral(password)} ` +
    "nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls " +
    `connection limit ${ROLE_CONNECTION_LIMIT}`
  );
}

function quoted(name: string): string {
  return pg.escapeIdentifier(name);
}

/** A concurrent or repeated call may have done the step already. */
async function ignoreCode(code: string, step: () => Promise<unknown>): Promise<void> {
  try {
    await step();
  } catch (error) {
    if (!(error instanceof pg.DatabaseError && error.code === code)) throw error;
  }
}

async function readAdmin(
  admin: () => Promise<{ user: string; password?: string }>,
): Promise<{ user: string; password?: string }> {
  try {
    return await admin();
  } catch {
    throw new ApplicationError("UNAVAILABLE", "The sandbox database isn't available yet.");
  }
}
