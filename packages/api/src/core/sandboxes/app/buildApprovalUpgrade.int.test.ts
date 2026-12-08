import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { NodePgSession } from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import pg from "pg";
import { inject, onTestFinished } from "vitest";

import {
  confirmedBuild,
  demoSandbox,
  connectDatabase,
  createEmptyTestDatabase,
  createLogger,
  employeeServices,
  expect,
  holdMigrationLock,
  type SandboxLive,
  sandboxTest,
  seedBuildApproval,
  storedCandidate,
  testLiveImage,
} from "#test/support";
import { sandboxRuns, sandboxes } from "../db";
import { buildDigest, migrationLaunchGeneration } from "../domain";
import { readStartupLiveBuild } from "./liveBuildStartup";
import { sealSandboxSecrets } from "./sandboxSecrets";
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
    const genesis = { release: live.dependencies.release, releaseIdentity, packages: [] };
    const startup = () => readStartupLiveBuild({ ...live.dependencies, releaseIdentity });
    const before = await storedApproval();
    await expect(startup()).resolves.toEqual(genesis);
    expect(before.approval).not.toHaveProperty("release_id");
    const journal = migrations.map(({ hash, folderMillis }) => ({
      hash,
      created_at: String(folderMillis),
    }));
    expect(await history()).toEqual(journal.slice(0, 49));

    await migrateThrough(databaseUrl, 49);
    await expect(startup()).resolves.toEqual(genesis);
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
    await expect(startup()).resolves.toEqual(genesis);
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

upgradeTest(
  "a repeatable-read startup waiting on the migration lock sees the newly confirmed build",
  async ({ databaseUrl, orm }) => {
    await migrateThrough(databaseUrl, 49);
    const logger = createLogger("silent");
    const reader = connectDatabase(databaseUrl, logger, { maxConnections: 1 });
    onTestFinished(() => reader.close());
    await reader.orm.execute(
      sql`set session characteristics as transaction isolation level repeatable read`,
    );
    const packages = ["sha256:" + "a".repeat(64)];
    const lock = await holdMigrationLock(databaseUrl);
    const startup = readStartupLiveBuild({ orm: reader.orm, logger, ...testLiveImage });
    try {
      await expect.poll(() => lock.hasWaitingSession()).toBe(true);
      await migrateThrough(databaseUrl, 50);
      await seedBuildApproval(orm, packages, confirmedBuild());
    } finally {
      await lock.release();
    }

    await expect(startup).resolves.toEqual({ ...testLiveImage, packages });
  },
);

sandboxTest.for(["ledger missing", "release columns missing"] as const)(
  "fails closed when the release schema contradicts its ledger (%s)",
  async (fault, { orm }) => {
    if (fault === "ledger missing") {
      await orm.execute(
        sql`delete from drizzle.__drizzle_migrations where created_at = ${migrations[50]!.folderMillis}`,
      );
    } else {
      await orm.execute(sql`alter table module_builds drop column activation_order`);
    }

    await expect(
      readStartupLiveBuild({
        orm,
        release: "1.0",
        releaseIdentity,
        logger: createLogger("silent"),
      }),
    ).rejects.toThrow();
  },
);

async function migrateThrough(databaseUrl: string, lastIndex: 48 | 49 | 50) {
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
  // Seed the fields written by 0048 before the release columns exist.
  const { orm, release, secretBox } = live.dependencies;
  const candidate = await storedCandidate(live);
  const build = { release, releaseIdentity, packages: [candidate.digest] };
  const input = { sandboxId: randomUUID(), runId: randomUUID(), buildDigest: buildDigest(build) };
  const now = new Date("2026-01-01T10:00:00Z");
  const userId = live.owner.user!.userId;
  const credentialHash = "a".repeat(64);
  await orm.insert(sandboxes).values({
    id: input.sandboxId,
    name: demoSandbox.name,
    createdBy: userId,
    slot: "AGENT",
    build,
    buildDigest: input.buildDigest,
    startingData: demoSandbox.startingData,
    lastUsedAt: now,
    preparedAt: now,
    secrets: sealSandboxSecrets(secretBox, {
      databasePassword: randomUUID(),
      sandboxKey: randomUUID(),
    }),
  });
  await orm.insert(sandboxRuns).values({
    id: input.runId,
    sandboxId: input.sandboxId,
    slot: "AGENT",
    startedBy: userId,
    viaAgentConnection: live.agent.agentConnection!.id,
    build,
    buildDigest: input.buildDigest,
    startedAt: now,
    baseBuildDigest: buildDigest({ ...build, packages: [] }),
    state: "READY",
    migrations: { releaseStep: "APPLIED" },
    attestedReleaseIdentity: releaseIdentity,
    credentialHash,
    migrationWitness: {
      state: "ACKNOWLEDGED",
      formatVersion: 1,
      preparationGeneration: randomUUID(),
      launchGeneration: migrationLaunchGeneration(credentialHash),
      buildDigest: input.buildDigest,
      releaseIdentity,
      reachedReady: true,
    },
  });
  const id = randomUUID();
  // The current repository returns release fields that did not exist on 0048.
  await live.dependencies.orm.execute(sql`
    insert into module_builds (id, build, build_digest, tested_in_run, sandbox_name, starting_data,
                               started_by_agent, approved_by, approved_at, base_released_build_id, base_build_digest)
    select ${id}, r.build, r.build_digest, r.id, s.name, s.starting_data,
           r.via_agent_connection is not null, ${live.owner.user!.userId}, '2026-01-02T00:00:00Z',
           r.base_released_build_id, r.base_build_digest
    from sandbox_runs r join sandboxes s on s.id = r.sandbox_id where r.id = ${input.runId}
  `);
  return { id, input };
}
