import { createHash, randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { selfHostedSlots } from "@getbroccoli/api";
import {
  claimFreshPackageRun,
  demoSandbox,
  expect,
  sandboxAgentTest as test,
  sandboxRuns,
  storeSandboxExample,
  SYSTEM,
  TEST_OWNER,
} from "#test/support";

const releaseIdentity = "sha256:" + "1".repeat(64);
const buildFields = "release releaseIdentity packages { module version digest }";
const fields = `id testedInRun sandboxName startingData startedByAgent approvedBy approvedByViewer approvedAt buildDigest
  build { ${buildFields} }`;

test("the owner retains one exact Example approval after the sandbox is stopped and deleted", async ({
  env,
  live,
  orm,
}) => {
  const { entry, packageId } = await storeSandboxExample(live);
  const { service, claim, control, receipt } = await claimFreshPackageRun(live, releaseIdentity, {
    candidate: { id: packageId, digest: entry.digest },
  });
  expect(await control.acknowledgeMigration(SYSTEM, claim.credential, receipt)).toBe(true);
  expect(
    await control.reportRunState(SYSTEM, claim.credential, { state: "READY", releaseIdentity }),
  ).toBe(true);
  const sandboxServer = {
    releaseIdentity,
    sandboxSlots: selfHostedSlots({
      slots: [],
      release: live.dependencies.release,
      releaseIdentity,
      admission: live.dependencies.admission,
      packages: live.dependencies.packages,
      prepareCommand: [process.execPath, "-e", "process.exit(0)"],
    }),
  };
  await env.restart(sandboxServer);
  await env.changeUserName(TEST_OWNER.email, "Approval owner");
  const { browser } = await env.signIn(TEST_OWNER);
  const inventory = async () =>
    (await (await browser.graphql("{ enabledModules { id } }")).json()) as {
      data: { enabledModules: { id: string }[] };
    };
  const before = await inventory();
  expect(before.data.enabledModules).toContainEqual({ id: "timeOff" });
  expect(before.data.enabledModules).not.toContainEqual({ id: entry.moduleId });
  const digest = (packages: string[]) =>
    "sha256:" +
    createHash("sha256").update(JSON.stringify({ packages, releaseIdentity })).digest("hex");
  const review = await browser.graphql(
    `query($id: ID!) { storedSandbox(id: $id) { buildApproval { runId buildDigest refusal } } }`,
    { id: claim.sandboxId },
  );
  const {
    data: { storedSandbox },
  } = (await review.json()) as {
    data: {
      storedSandbox: {
        buildApproval: { runId: string; buildDigest: string; refusal: string | null };
      };
    };
  };
  expect(storedSandbox.buildApproval).toEqual({
    runId: claim.id,
    buildDigest: digest([entry.digest]),
    refusal: null,
  });
  const { runId, buildDigest } = storedSandbox.buildApproval;
  const input = { sandboxId: claim.sandboxId, runId, buildDigest };
  const approve = async () =>
    (
      await browser.graphql(
        `mutation($input: SandboxBuildApproveInput!) { sandboxes { approveBuild(input: $input) {
      approvedSandboxBuild { ${fields} } error { __typename }
    } } }`,
        { input },
      )
    ).json();

  const first: unknown = await approve();
  const { data } = first as {
    data: {
      sandboxes: { approveBuild: { approvedSandboxBuild: { id: string; approvedAt: string } } };
    };
  };
  const approved = data.sandboxes.approveBuild.approvedSandboxBuild;
  const image = { release: live.dependencies.release, releaseIdentity };
  const exampleBuild = {
    ...image,
    packages: [{ module: entry.moduleId, version: entry.version, digest: entry.digest }],
  };
  expect(approved.id).toBeTypeOf("string");
  expect(approved.approvedAt).toBeTypeOf("string");
  expect(first).toEqual({
    data: {
      sandboxes: {
        approveBuild: {
          error: null,
          approvedSandboxBuild: {
            id: approved.id,
            approvedAt: approved.approvedAt,
            approvedBy: "Approval owner",
            approvedByViewer: true,
            testedInRun: claim.id,
            buildDigest: input.buildDigest,
            startedByAgent: true,
            sandboxName: demoSandbox.name,
            startingData: demoSandbox.startingData,
            build: exampleBuild,
          },
        },
      },
    },
  });
  expect(await approve()).toEqual(first);
  await env.restart({ releaseIdentity });
  const refused = await browser.graphql(
    `mutation($id: ID!) { sandboxes { releaseBuild(input: {approvedBuildId: $id}) {
      attempt { id phase approval { id } } error { __typename }
    } } }`,
    { id: approved.id },
  );
  expect(await refused.json()).toEqual({
    data: {
      sandboxes: { releaseBuild: { attempt: null, error: { __typename: "UnavailableError" } } },
    },
  });
  const status = async (id: string) =>
    (
      await browser.graphql(
        `query($id: ID!) { sandboxes {
        activeRelease { id }
        releaseAttempt(approvedBuildId: $id) {
          id phase refusal failure failedMigration { moduleId migrations } approval { id }
        }
      } }`,
        { id },
      )
    ).json();
  expect(await status(approved.id)).toEqual({
    data: { sandboxes: { activeRelease: null, releaseAttempt: null } },
  });
  const history = async () =>
    (
      await browser.graphql(`{ sandboxes {
    slots { readout } approvedBuilds(first: 2) { edges { node { ${fields} } } }
  } }`)
    ).json();
  const expected = {
    data: {
      sandboxes: {
        slots: [{ readout: "SLOT_NOT_SET_UP" }, { readout: "SLOT_NOT_SET_UP" }],
        approvedBuilds: { edges: [{ node: approved }] },
      },
    },
  };
  await service.stop(live.owner, input);
  expect(await history()).toEqual(expected);
  await service.delete(live.owner, input);
  expect(await history()).toEqual(expected);
  expect(await inventory()).toEqual(before);

  const next = await service.start(live.agent, demoSandbox);
  const [ordinary] = await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, next.runId));
  expect(ordinary).toMatchObject({
    build: { packages: [], releaseIdentity },
    baseBuildDigest: digest([]),
  });
  await env.restart(sandboxServer);
  const liveBuilds = async () =>
    (
      await browser.graphql(`{ sandboxes {
      liveBuild { ${buildFields} }
      verifiedLiveBuild { ${buildFields} }
    } }`)
    ).json();
  const builtInBuild = { ...image, packages: [] };
  expect(await liveBuilds()).toEqual({
    data: { sandboxes: { liveBuild: builtInBuild, verifiedLiveBuild: builtInBuild } },
  });
  // Stage startup's persisted outcomes on the real approval retained after sandbox deletion.
  const activatedReleaseId = randomUUID();
  const failedMigration = {
    moduleId: "example",
    journal: "__example_migrations",
    migrations: ["0002_requests_unique"],
    sqlState: "23505",
  };
  for (const [phase, failure, refusal, activationOrder, stored] of [
    ["RELEASE_REFUSED", "BACKUP_SPACE", "BACKUP_SPACE", null, null],
    ["RELEASE_REFUSED", "LIVE_BUILD_CHANGED", "LIVE_BUILD_CHANGED", null, null],
    ["RELEASE_REFUSED", "unrecognised startup detail", null, null, null],
    ["RELEASE_ACTIVATED", null, null, 1n, null],
    ["RELEASE_FAILED", "BACKUP_SPACE", null, 1n, null],
    ["RELEASE_FAILED", "MIGRATION_FAILED", null, 1n, failedMigration],
  ] as const) {
    const releaseId = activationOrder === null ? randomUUID() : activatedReleaseId;
    await orm.execute(sql`
      update module_builds set release_id = ${releaseId}, phase = ${phase}, failure = ${failure},
        release_requested_by = approved_by, release_requested_at = approved_at,
        activation_order = ${activationOrder}, failed_migration = ${stored && JSON.stringify(stored)}
      where id = ${approved.id}
    `);
    const recordedFailure = failure === "MIGRATION_FAILED" ? failure : null;

    expect(await status(approved.id)).toEqual({
      data: {
        sandboxes: {
          activeRelease: null,
          releaseAttempt: {
            id: releaseId,
            phase,
            refusal,
            failure: recordedFailure,
            failedMigration: stored && { moduleId: stored.moduleId, migrations: stored.migrations },
            approval: { id: approved.id },
          },
        },
      },
    });
    if (phase === "RELEASE_ACTIVATED" || phase === "RELEASE_FAILED") {
      const overview = await browser.graphql(`{ sandboxes {
        items { id }
        liveBuild: verifiedLiveBuild { releaseIdentity }
        activeRelease { id }
        releaseAttempt { id phase }
        approvedBuilds(first: 2) { edges { node { id releaseAttempt { id phase } canRelease } } }
      } }`);
      const attempt = { id: releaseId, phase };
      expect(await overview.json()).toEqual({
        data: {
          sandboxes: {
            items: [{ id: next.sandboxId }],
            liveBuild: null,
            activeRelease: null,
            releaseAttempt: attempt,
            approvedBuilds: {
              edges: [{ node: { id: approved.id, releaseAttempt: attempt, canRelease: false } }],
            },
          },
        },
      });
      const legacy = await browser.graphql("{ sandboxes { liveBuild { releaseIdentity } } }");
      expect(await legacy.json()).toMatchObject({
        data: null,
        errors: [{ path: ["sandboxes", "liveBuild"] }],
      });
    }
  }
  // An unrelated ID must not fall back to the latest attempt.
  expect(await status(next.runId)).toMatchObject({
    data: { sandboxes: { releaseAttempt: null } },
  });
  await orm.execute(sql`
    update module_builds set phase = 'RELEASED', failure = null, failed_migration = null,
      released_at = approved_at
    where id = ${approved.id}
  `);
  expect(await liveBuilds()).toEqual({
    data: { sandboxes: { liveBuild: exampleBuild, verifiedLiveBuild: exampleBuild } },
  });
});
