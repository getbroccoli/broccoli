import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { NodePgSession } from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import pg from "pg";
import { inject, onTestFinished } from "vitest";

import {
  claimFreshPackageRun,
  connectDatabase,
  createEmptyTestDatabase,
  employeeServices,
  expect,
  type SandboxLive,
  sandboxTest,
  SYSTEM,
} from "#test/support";
import { createBuildApprovals } from "./buildApprovals";

const releaseIdentity = "sha256:" + "1".repeat(64);
const migrationsFolder = fileURLToPath(new URL("../../../../drizzle/", import.meta.url));
const migrations = readMigrationFiles({ migrationsFolder });

const upgradeTest = sandboxTest.extend<{ databaseUrl: string }>({
  // eslint-disable-next-line no-empty-pattern -- Vitest reads fixture dependencies from this pattern.
  databaseUrl: async ({}, use) => {
    const db = await createEmptyTestDatabase(inject("testRun"));
    onTestFinished(() => db.drop());
    await migrateThrough(db.url, 48);
    await use(db.url);
  },
});

upgradeTest(
  "preserves a 0048 approval and a 0049 department assignment through upgrade and a no-op rerun",
  async ({ databaseUrl, live, orm, seed }) => {
    const { id, input } = await seedApprovalOn0048(live);
    const storedApproval = async () => {
      const { rows } = await orm.execute<{
        approval: Record<string, unknown>;
        version: string;
        location: string;
      }>(sql`
        select to_jsonb(b) as approval, xmin::text as version, ctid::text as location
        from module_builds b where id = ${id}
      `);
      expect(rows).toHaveLength(1);
      return rows[0]!;
    };
    const history = async () => {
      const { rows } = await orm.execute(sql`
        select hash, created_at from drizzle.__drizzle_migrations order by id
      `);
      return rows;
    };
    const before = await storedApproval();
    expect(before.approval).not.toHaveProperty("release_id");
    const journal = migrations.map(({ hash, folderMillis }) => ({
      hash,
      created_at: String(folderMillis),
    }));
    expect(await history()).toEqual(journal.slice(0, 49));

    await migrateThrough(databaseUrl, 49);
    expect(await history()).toEqual(journal.slice(0, 50));
    expect(await storedApproval()).toEqual(before);

    const department = await seed.department("Engineering");
    const employee = await seed.employee({ departmentId: department.id });
    const departments = employeeServices(orm);
    const expectAssignment = async () => {
      expect(await departments.listDepartments(live.owner)).toEqual([
        { ...department, peopleCount: 1 },
      ]);
      const { rows } = await orm.execute(sql`
        select department_id from employees where id = ${employee.id}
      `);
      expect(rows).toEqual([{ department_id: department.id }]);
    };
    await expectAssignment();

    const db = connectDatabase(databaseUrl, live.dependencies.logger);
    onTestFinished(() => db.close());
    await db.migrate([], { checkLineage: true });

    await expectAssignment();
    const upgraded = await storedApproval();
    expect(upgraded).toMatchObject({
      ...before,
      approval: {
        ...before.approval,
        release_id: null,
        release_requested_by: null,
        release_requested_at: null,
        phase: null,
        failure: null,
        activation_order: null,
        released_at: null,
      },
    });
    expect(await history()).toEqual(journal);
    const approvals = createBuildApprovals({ ...live.dependencies, releaseIdentity });
    const retried = await approvals.approveBuild(live.owner, input);
    expect(retried).toMatchObject({
      id,
      testedInRun: input.runId,
      buildDigest: input.buildDigest,
      baseBuildDigest: before.approval.base_build_digest,
      baseReleasedBuildId: before.approval.base_released_build_id,
      releaseId: null,
      releaseRequestedBy: null,
      releaseRequestedAt: null,
      phase: null,
      failure: null,
      activationOrder: null,
      releasedAt: null,
    });
    const detail = await approvals.approvalForSandbox(live.owner, input.sandboxId, input.runId);
    expect(detail?.approval).toEqual(retried);
    const page = await approvals.approvals(live.owner, { first: 2 });
    expect(page.edges.map(({ node }) => node)).toEqual([retried]);

    expect(await storedApproval()).toEqual(upgraded);
    await db.migrate([], { checkLineage: true });
    expect(await history()).toEqual(journal);
    expect(await storedApproval()).toEqual(upgraded);
    await expectAssignment();
  },
);

async function migrateThrough(databaseUrl: string, lastIndex: 48 | 49) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const dialect = new PgDialect();
    await dialect.migrate(
      migrations.slice(0, lastIndex + 1),
      new NodePgSession(client, dialect, undefined),
      {
        migrationsFolder,
      },
    );
  } finally {
    await client.end();
  }
}

async function seedApprovalOn0048(live: SandboxLive) {
  const { claim, control, receipt } = await claimFreshPackageRun(live, releaseIdentity);
  expect(await control.acknowledgeMigration(SYSTEM, claim.credential, receipt)).toBe(true);
  expect(
    await control.reportRunState(SYSTEM, claim.credential, { state: "READY", releaseIdentity }),
  ).toBe(true);
  const id = randomUUID();
  const input = { sandboxId: claim.sandboxId, runId: claim.id, buildDigest: receipt.buildDigest };
  // The current repository returns release fields that did not exist on 0048.
  await live.dependencies.orm.execute(sql`
    insert into module_builds (id, build, build_digest, tested_in_run, sandbox_name, starting_data,
                               started_by_agent, approved_by, approved_at, base_released_build_id, base_build_digest)
    select ${id}, r.build, r.build_digest, r.id, s.name, s.starting_data,
           r.via_agent_connection is not null, ${live.owner.user!.userId}, '2026-01-02T00:00:00Z',
           r.base_released_build_id, r.base_build_digest
    from sandbox_runs r join sandboxes s on s.id = r.sandbox_id where r.id = ${claim.id}
  `);
  return { id, input };
}
