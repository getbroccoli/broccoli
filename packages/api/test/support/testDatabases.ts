import { tmpdir } from "node:os";
import { sql } from "drizzle-orm";
import pg from "pg";
import { onTestFinished } from "vitest";

import type { Orm } from "@getbroccoli/sdk/db";

import { connectDatabase, type ModuleJournal } from "../../src/core/db";
import { createPostgresSandboxDatabases, type SandboxDatabases } from "../../src/core/sandboxes";
import { createLogger } from "../../src/core/logger";

/** One `pnpm test:e2e` run: every database it creates is named after `runId`. */
export interface TestRun {
  serverUrl: string;
  runId: string;
}

export interface TestDatabase {
  url: string;
  drop(): Promise<void>;
}

const TEST_DATABASE_NAME = /^broccoli_test_[a-z0-9_]+$/;

/** Creates the run's template database and applies core's migrations and `journals` to it once. */
export async function createTemplateDatabase(
  run: TestRun,
  journals: readonly ModuleJournal[],
): Promise<void> {
  const name = templateName(run);
  await withServerClient(run, (client) => createDatabase(client, name));
  const database = connectDatabase(databaseUrl(run, name), createLogger("silent"));
  try {
    await database.migrate(journals);
    await silenceNotificationProcesses(database.orm);
    await seedDocumentCategories(database.orm);
  } finally {
    await database.close();
  }
}

/**
 * Turns the built-in notification processes off for tests, so creating a task starts no
 * notification run unless a test turns one on.
 */
export async function silenceNotificationProcesses(orm: Orm): Promise<void> {
  await orm.execute(
    sql`update processes set turned_on_at = null where "key" in ('notifications.task_created', 'notifications.task_done')`,
  );
}

/**
 * The categories of a company that kept documents before it could choose them: who sees their files
 * is left to the permission profiles. Tests of the setup delete them first.
 */
async function seedDocumentCategories(orm: Orm): Promise<void> {
  await orm.execute(sql`
    insert into document_categories (key, name, kind, sensitive, approval_process_key, position)
    values
      ('contract', 'Contract', 'EMPLOYEE_DOCUMENTS', false, null, 1),
      ('right_to_work', 'Right to work', 'EMPLOYEE_DOCUMENTS', true, null, 2),
      ('identity', 'Identity', 'EMPLOYEE_DOCUMENTS', true, null, 3),
      ('payslips', 'Payslips', 'EMPLOYEE_DOCUMENTS', false, null, 4),
      ('fit_notes', 'Fit notes', 'EMPLOYEE_DOCUMENTS', true, null, 5),
      ('certificates', 'Certificates and training', 'EMPLOYEE_DOCUMENTS', false, 'manager_approval', 6),
      ('performance_review', 'Performance review', 'EMPLOYEE_DOCUMENTS', false, null, 7),
      ('disciplinary', 'Disciplinary and grievance', 'EMPLOYEE_DOCUMENTS', true, null, 8),
      ('other', 'Other', 'EMPLOYEE_DOCUMENTS', false, null, 9),
      ('policies', 'Policies', 'COMPANY_DOCUMENTS', false, null, 10),
      ('handbook', 'Handbook', 'COMPANY_DOCUMENTS', false, null, 11)`);
}

/** A fresh database cloned from the run's migrated template. */
export async function createTestDatabase(run: TestRun): Promise<TestDatabase> {
  return createRunDatabase(run, templateName(run));
}

/** A fresh database with no migrations applied. */
export async function createEmptyTestDatabase(run: TestRun): Promise<TestDatabase> {
  return createRunDatabase(run);
}

/** Drops every database this run created, including ones left by failed tests. */
export async function dropRunDatabases(run: TestRun): Promise<void> {
  await withServerClient(run, async (client) => {
    const { rows } = await client.query<{ datname: string }>(
      "select datname from pg_database where starts_with(datname, $1)",
      [runPrefix(run)],
    );
    for (const { datname } of rows) {
      await dropDatabase(client, datname);
    }
  });
}

async function createRunDatabase(run: TestRun, template?: string): Promise<TestDatabase> {
  const name = `${runPrefix(run)}${crypto.randomUUID().slice(0, 8)}`;
  await withServerClient(run, (client) => createDatabase(client, name, template));
  return {
    url: databaseUrl(run, name),
    drop: () => withServerClient(run, (client) => dropDatabase(client, name)),
  };
}

async function createDatabase(client: pg.Client, name: string, template?: string): Promise<void> {
  const templateClause = template ? ` template ${quoteTestDatabaseName(template)}` : "";
  await client.query(`create database ${quoteTestDatabaseName(name)}${templateClause}`);
}

async function dropDatabase(client: pg.Client, name: string): Promise<void> {
  await client.query(`drop database if exists ${quoteTestDatabaseName(name)} with (force)`);
}

/** Refuses any name outside the test namespace, so the harness can never touch real data. */
function quoteTestDatabaseName(name: string): string {
  if (!TEST_DATABASE_NAME.test(name)) {
    throw new Error(`Refusing to touch non-test database "${name}"`);
  }
  return pg.escapeIdentifier(name);
}

function runPrefix(run: TestRun): string {
  return `broccoli_test_${run.runId}_`;
}

function templateName(run: TestRun): string {
  return `${runPrefix(run)}template`;
}

function databaseUrl(run: TestRun, name: string): string {
  const url = new URL(run.serverUrl);
  url.pathname = `/${name}`;
  return url.href;
}

async function withServerClient<T>(
  run: TestRun,
  work: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const client = new pg.Client({ connectionString: run.serverUrl });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

export function testSandboxDatabases(databaseServerUrl: string): SandboxDatabases {
  const url = new URL(databaseServerUrl);
  const databases = createPostgresSandboxDatabases({
    server: { host: url.hostname, port: Number(url.port || 5432) },
    dataFolder: tmpdir(),
    admin: () =>
      Promise.resolve({
        user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password) || undefined,
      }),
  });
  const ids = new Set<string>();
  onTestFinished(async () => {
    await Promise.all([...ids].map((id) => databases.drop(id)));
  });
  return {
    ...databases,
    freeBytes: () => Promise.resolve(Number.MAX_SAFE_INTEGER),
    create: async (id, password) => {
      ids.add(id);
      await databases.create(id, password);
    },
  };
}
