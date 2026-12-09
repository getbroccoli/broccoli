import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { readFile, statfs } from "node:fs/promises";

import pg from "pg";
import { ApplicationError } from "@getbroccoli/sdk";

import { budgetedSandboxRoom, SANDBOX_ROLE_CONNECTION_LIMIT, sandboxDatabaseName } from "../domain";
import type { SandboxDatabases } from "../ports";

/** Where self-hosted Compose runs the sandbox server: the `postgres-sandbox` service. */
const SANDBOX_SERVER = { host: "postgres-sandbox", port: 5432 } as const;

/** The sandbox server's data volume, mounted read-only into live only to measure its free room. */
const SELF_HOSTED_SANDBOX_DATA_FOLDER = "/run/broccoli/sandbox-postgres-data";

/** The admin login the sandbox server's entrypoint generates, mounted read-only into live. */
const ADMIN_PASSWORD_FILE = "/run/broccoli/sandbox-postgres/admin-password";

/** The sandbox server's built-in superuser. */
const ADMIN_USER = "postgres";

/** Admin work on the maintenance database: databases always target `postgres`, never a sandbox's. */
export function createPostgresSandboxDatabases({
  server,
  admin,
  ...volume
}: {
  server: { host: string; port: number };
  /** The admin login, read when first needed. */
  admin: () => Promise<{ user: string; password?: string }>;
} & (
  { dataFolder: string } | { freeBytes: (client: pg.Client) => Promise<number> }
)): SandboxDatabases {
  const asAdmin = async <T>(
    work: (client: pg.Client) => Promise<T>,
    limits?: Pick<pg.ClientConfig, "connectionTimeoutMillis" | "statement_timeout">,
  ): Promise<T> => {
    const client = new pg.Client({
      ...server,
      ...(await readAdmin(admin)),
      ...limits,
      database: "postgres",
    });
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
        const role = await client.query("select 1 from pg_roles where rolname = $1", [name]);
        if (role.rowCount === 0) {
          await client.query(createRole(name, password));
        }
        // Closed until only its role may connect: another slot's run must not slip in meanwhile.
        await ignoreCode(DUPLICATE_DATABASE, () =>
          client.query(
            `create database ${quoted(name)} owner ${quoted(name)} allow_connections false`,
          ),
        );
        await client.query(`revoke connect, temporary on database ${quoted(name)} from public`);
        await client.query(`grant connect on database ${quoted(name)} to ${quoted(name)}`);
        await client.query(`alter database ${quoted(name)} allow_connections true`);
        // Every database, the maintenance ones included, so a role reaches only its own.
        await client.query("begin");
        try {
          await client.query("select pg_advisory_xact_lock(hashtext($1))", [
            MAINTENANCE_DATABASE_ACL_LOCK,
          ]);
          await client.query("revoke connect on database postgres from public");
          await client.query("revoke connect on database template1 from public");
          await client.query("commit");
        } catch (error) {
          await client.query("rollback").catch(() => {});
          throw error;
        }
      }),
    allowLogin: (sandboxId, password) =>
      asAdmin(async (client) => {
        const name = sandboxDatabaseName(sandboxId);
        await client.query(
          `alter role ${quoted(name)} login password ${client.escapeLiteral(scramVerifier(password))}`,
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
    freeBytes: () =>
      "freeBytes" in volume
        ? asAdmin(volume.freeBytes, { connectionTimeoutMillis: 3_000, statement_timeout: 10_000 })
        : volumeFreeBytes(volume.dataFolder),
    sizeBytes: (sandboxId) =>
      asAdmin(async (client) => {
        const size = await client.query<{ size: string }>(
          "select pg_database_size(datname) as size from pg_database where datname = $1",
          [sandboxDatabaseName(sandboxId)],
        );
        return size.rows[0] ? Number(size.rows[0].size) : null;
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
    server: SANDBOX_SERVER,
    dataFolder: SELF_HOSTED_SANDBOX_DATA_FOLDER,
    admin: readAdminPassword,
  });
}

/** Managed live estimates room using its configured sandbox volume size and Postgres usage. */
export function managedSandboxDatabases(volumeBytes: number): SandboxDatabases {
  return createPostgresSandboxDatabases({
    server: SANDBOX_SERVER,
    admin: readAdminPassword,
    async freeBytes(client) {
      const { rows } = await client.query<{ used: string }>(
        "select sum(pg_database_size(datname))::text as used from pg_database",
      );
      const used = rows[0]?.used;
      if (
        typeof used !== "string" ||
        !/^[0-9]+$/.test(used) ||
        !Number.isSafeInteger(Number(used))
      ) {
        throw new Error("Sandbox Postgres returned an invalid volume size");
      }
      return budgetedSandboxRoom(volumeBytes, Number(used));
    },
  });
}

async function volumeFreeBytes(dataFolder: string): Promise<number> {
  const volume = await statfs(dataFolder);
  return volume.bavail * volume.bsize;
}

async function readAdminPassword(): Promise<{ user: string; password: string }> {
  return { user: ADMIN_USER, password: (await readFile(ADMIN_PASSWORD_FILE, "utf8")).trim() };
}

/** Postgres error codes a retried step meets when an earlier attempt already got that far. */
const DUPLICATE_DATABASE = "42P04";
const UNDEFINED_OBJECT = "42704";

/**
 * Serializes the maintenance databases' ACL writes: two creates updating the same `pg_database`
 * rows at once make Postgres answer SQLSTATE XX000, "tuple concurrently updated".
 */
const MAINTENANCE_DATABASE_ACL_LOCK = "broccoli.sandbox_maintenance_database_acl";

function createRole(name: string, password: string): string {
  return (
    `create role ${quoted(name)} login password ${pg.escapeLiteral(scramVerifier(password))} ` +
    "nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls " +
    `connection limit ${SANDBOX_ROLE_CONNECTION_LIMIT}`
  );
}

/** PBKDF2 rounds of the verifier, as Postgres itself uses by default. */
const SCRAM_ITERATIONS = 4096;

/**
 * The password's SCRAM-SHA-256 verifier, which Postgres stores as it is: a statement Postgres logs,
 * failed or not, holds no password, and the verifier alone signs nobody in. Passwords are
 * base64url, so SASLprep leaves them unchanged.
 */
function scramVerifier(password: string): string {
  const salt = randomBytes(16);
  const salted = pbkdf2Sync(password, salt, SCRAM_ITERATIONS, 32, "sha256");
  const clientKey = createHmac("sha256", salted).update("Client Key").digest();
  const storedKey = createHash("sha256").update(clientKey).digest();
  const serverKey = createHmac("sha256", salted).update("Server Key").digest();
  return `SCRAM-SHA-256$${SCRAM_ITERATIONS}:${salt.toString("base64")}$${storedKey.toString("base64")}:${serverKey.toString("base64")}`;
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
