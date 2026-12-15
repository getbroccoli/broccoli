import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import {
  claimFreshPackageRun,
  confirmedBuild,
  demoSandbox,
  emptyEmployeeDirectory,
  expect,
  sandboxTest as test,
  seedBuildApproval,
  SYSTEM,
  type SandboxLive,
} from "#test/support";
import { sandboxes, sandboxRuns } from "../db";
import { buildDigest } from "../domain";

test("the owner sees the latest run and may open its ready sandbox", async ({ live, orm }) => {
  const first = await live.start();
  await live.end(first.runId);
  const next = await live.service.startStored(live.agent, { sandboxId: first.sandboxId });
  await live.prepare(next.runId);
  const claimed = await live.control.claim(SYSTEM, "AGENT");
  await live.control.reportRunState(SYSTEM, claimed!.credential, { state: "READY", journals: [] });
  const [row] = await orm.select().from(sandboxes);
  const [run] = await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, next.runId));
  const build = { release: live.dependencies.release, packages: [] };
  expect(await live.service.status(live.owner, {})).toEqual({
    sandboxes: [
      {
        sandboxId: first.sandboxId,
        name: demoSandbox.name,
        startingData: demoSandbox.startingData,
        lastUsedAt: row!.lastUsedAt,
        build,
        buildDigest: buildDigest(build),
        readyDigest: null,
        lastPublish: null,
        run: {
          runId: next.runId,
          state: "READY",
          endReason: null,
          startedAt: run!.startedAt,
          endedAt: null,
          startingDatabase: "FRESH_DATABASE",
          migrations: { releaseStep: "APPLIED", journals: [] },
          guidance: null,
        },
      },
    ],
  });
  expect(
    (
      await live.service.openTicket(live.owner, { sandboxId: first.sandboxId }, () =>
        Promise.resolve("https://hr.example.com"),
      )
    ).url,
  ).toContain("/sign-in#");
  expect(await live.service.status(newConnection(live), {})).toMatchObject({
    sandboxes: [{ sandboxId: first.sandboxId }],
  });
});

test("shows the failed migration from the preview’s publish attempt", async ({ live, orm }) => {
  const { sandboxId, runId } = await live.start();
  const failedMigration = {
    moduleId: "acme.example",
    journal: "example_migrations",
    migrations: ["0002_notes"],
    sqlState: "23505",
  };
  const version = { module: "acme.example", version: "0.1.2" };
  const failed = await seedBuildApproval(orm, [], {
    ...confirmedBuild(),
    ...version,
    testedInRun: runId,
    phase: "RELEASE_FAILED",
    failure: "MIGRATION_FAILED",
    failedMigration,
    releasedAt: null,
  });

  const status = await live.service.status(live.agent, { sandboxId });

  expect(status.sandboxes[0]?.lastPublish).toMatchObject({
    outcome: "PUBLISH_FAILED_AND_PUT_BACK",
    buildDigest: failed.buildDigest,
    ...version,
    failure: "MIGRATION_FAILED",
    failedMigration: { moduleId: failedMigration.moduleId, migrations: failedMigration.migrations },
  });
});

test("shows no publish outcome when the only attempt is from another person's preview", async ({
  live,
  orm,
  seed,
}) => {
  const other = await seed.user({ email: "avery.stone@example.com", name: "Avery Stone" });
  const foreign = await live.start();
  await live.end(foreign.runId);
  await orm.execute(
    sql`update sandboxes set created_by = ${other.id} where id = ${foreign.sandboxId}`,
  );
  const { sandboxId } = await live.start();
  await seedBuildApproval(orm, [], { ...confirmedBuild(), testedInRun: foreign.runId });

  const status = await live.service.status(live.agent, { sandboxId });

  expect(status.sandboxes[0]?.lastPublish).toBeNull();
});

test.for(["request review", "restart", "changed build", "reconnect"] as const)(
  "%s exposes the preview's current ready digest",
  async (action, { live, orm }) => {
    const image = "sha256:" + "1".repeat(64);
    const { claim, receipt, service, control } = await claimFreshPackageRun(live, image);
    await control.acknowledgeMigration(SYSTEM, claim.credential, receipt);
    await control.reportRunState(SYSTEM, claim.credential, {
      state: "READY",
      releaseIdentity: image,
    });
    const input = { sandboxId: claim.sandboxId };
    await live.dependencies.transact((tx) => service.requestReview(live.agent, tx, input));
    expect(await service.read(live.owner, input.sandboxId)).toMatchObject({
      readyDigest: receipt.buildDigest,
    });
    if (action === "restart") {
      await service.stop(live.agent, input);
      await service.startStored(live.agent, input);
    }
    if (action === "changed build") await service.update(live.agent, { ...input, packageIds: [] });
    const readyDigest = action === "changed build" ? null : receipt.buildDigest;
    expect(await orm.select().from(sandboxes)).toMatchObject([{ readyDigest }]);
    expect(await service.read(live.owner, input.sandboxId)).toMatchObject({ readyDigest });
    expect(
      await service.status(action === "reconnect" ? newConnection(live) : live.agent, input),
    ).toMatchObject({ sandboxes: [{ ...input, readyDigest }] });
  },
);

function newConnection(live: SandboxLive) {
  return PrincipalSecurityContext.user(live.owner.user!, emptyEmployeeDirectory, {
    agentConnection: { ...live.agent.agentConnection!, id: randomUUID() },
  });
}
