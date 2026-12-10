import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { ApolloServer } from "@apollo/server";
import { unwrapResolverError } from "@apollo/server/errors";
import { eq } from "drizzle-orm";
import { assert, onTestFinished } from "vitest";
import type { GraphqlContext } from "@getbroccoli/sdk/graphql";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import {
  ADMIN,
  createGraphqlContext,
  demoSandbox,
  expect,
  sandboxRunState,
  sandboxTest,
  type SandboxLive,
} from "#test/support";
import {
  createBuildApprovals,
  createSandboxService,
  sandboxes,
  sandboxRuns,
  type SandboxService,
} from "../../../core/sandboxes";
import { createResolvers } from "./resolvers";

const readSettings = "{ previewSettings { liveCopy } }";
const setSettings = `mutation ($on: Boolean!) {
  sandboxes { setPreviewLiveCopy(input: {on: $on}) { settings { liveCopy } } }
}`;
const test = sandboxTest.extend<{ settings: ReturnType<typeof settingsApi> }>({
  settings: async ({ live }, use) => use(settingsApi(live)),
});

test("preview settings default to live copy off", async ({ live, settings }) => {
  expect(await settings.read(live.owner)).toMatchObject({
    data: { previewSettings: { liveCopy: false } },
  });
});

test("live without a sandbox slot reads live copy off", async ({ live }) => {
  const slotless = settingsApi(live, null);

  expect(await slotless.read(live.owner)).toMatchObject({
    data: { previewSettings: { liveCopy: false } },
  });
});

test("the owner can turn live copy on and read it back", async ({ live, settings }) => {
  await settings.change(live.owner, true);

  expect(await settings.read(live.owner)).toMatchObject({
    data: { previewSettings: { liveCopy: true } },
  });
});

test.for(["admin", "agent"] as const)(
  "%s cannot read preview settings",
  async (who, { live, settings }) => {
    await settings.read(who === "admin" ? ADMIN : live.agent);

    expect(settings.refusal).toMatchObject({ code: "FORBIDDEN" });
  },
);

test.for(["admin", "agent"] as const)(
  "%s cannot turn live copy on",
  async (who, { live, settings }) => {
    await settings.write(who === "admin" ? ADMIN : live.agent, true);

    expect(settings.refusal).toMatchObject({ code: "FORBIDDEN" });
  },
);

test("turning off drops both a running copy and a stopped copy before returning", async ({
  live,
  orm,
  seed,
  settings,
}) => {
  const running = await live.start();
  const stoppedId = randomUUID();
  const otherOwner = await seed.user({ email: "avery.stone@example.com" });
  const [preview] = await orm.select().from(sandboxes).where(eq(sandboxes.id, running.sandboxId));
  await orm.insert(sandboxes).values({
    ...preview!,
    id: stoppedId,
    createdBy: otherOwner.id,
    startingData: "FULL_SNAPSHOT",
  });
  await orm
    .update(sandboxes)
    .set({ startingData: "FULL_SNAPSHOT" })
    .where(eq(sandboxes.id, running.sandboxId));
  await orm.update(sandboxRuns).set({ state: "READY" }).where(eq(sandboxRuns.id, running.runId));
  const { databases } = live.dependencies;
  for (const id of [running.sandboxId, stoppedId]) {
    await databases.create(id, randomBytes(32).toString("base64url"));
    expect(await databases.sizeBytes(id)).toBeGreaterThan(0);
  }
  await settings.change(live.owner, true);

  await settings.change(live.owner, false);

  expect(await databases.sizeBytes(running.sandboxId)).toBeNull();
  expect(await databases.sizeBytes(stoppedId)).toBeNull();
});

test.for(["running", "stopped"] as const)(
  "turning off puts a %s preview back on demo data",
  async (state, { live, orm, settings }) => {
    const { sandboxId, runId } = await live.start();
    if (state === "stopped") await live.end(runId);
    else await orm.update(sandboxRuns).set({ state: "READY" }).where(eq(sandboxRuns.id, runId));
    await settings.change(live.owner, true);
    await orm
      .update(sandboxes)
      .set({ startingData: "FULL_SNAPSHOT" })
      .where(eq(sandboxes.id, sandboxId));

    await settings.change(live.owner, false);

    const stored = await live.service.read(live.owner, sandboxId);
    expect(stored.startingData).toBe("DEMO_DATA");
    const runs = await orm.select().from(sandboxRuns).where(eq(sandboxRuns.sandboxId, sandboxId));
    if (state === "stopped") expect(runs.map(({ state }) => state)).toEqual(["ENDED"]);
    else {
      expect(await sandboxRunState(orm, runId)).toMatchObject({ state: "ENDED" });
      expect(runs.filter(({ endedAt }) => endedAt === null)).toMatchObject([
        { state: "PREPARING" },
      ]);
    }
  },
);

test("turning off twice succeeds with live copy still off", async ({ live, settings }) => {
  await settings.change(live.owner, true);
  await settings.change(live.owner, false);

  await settings.change(live.owner, false);

  expect(await settings.read(live.owner)).toMatchObject({
    data: { previewSettings: { liveCopy: false } },
  });
});

test.for([
  ["start", "switch"],
  ["start", "agent"],
  ["update", "switch"],
  ["update", "agent"],
] as const)(
  "racing an agent %s against turning off leaves demo data when %s is called first",
  async ([action, first], { live, orm, settings }) => {
    const service = createSandboxService({
      ...live.dependencies,
      copyLive: () => Promise.resolve({ bytes: 0 }),
    });

    for (let round = 0; round < 10; round++) {
      const current = await service.start(live.agent, demoSandbox);
      await orm
        .update(sandboxRuns)
        .set({ state: "READY" })
        .where(eq(sandboxRuns.id, current.runId));
      await settings.change(live.owner, true);
      await orm
        .update(sandboxes)
        .set({ startingData: "FULL_SNAPSHOT" })
        .where(eq(sandboxes.id, current.sandboxId));
      const off = () => settings.change(live.owner, false);
      const agent = () =>
        action === "start"
          ? service.start(live.agent, demoSandbox)
          : service.update(live.agent, { sandboxId: current.sandboxId, packageIds: [] });

      const [switchResult, agentResult] = await (first === "switch"
        ? Promise.allSettled([off(), agent()])
        : Promise.allSettled([agent(), off()]).then(([a, b]) => [b, a] as const));

      expect(switchResult).toMatchObject({ status: "fulfilled" });
      if (agentResult.status === "rejected")
        expect(agentResult.reason).toMatchObject({ code: "CONFLICT" });
      expect(await sandboxRunState(orm, current.runId)).toMatchObject({ state: "ENDED" });
      expect(await service.read(live.owner, current.sandboxId)).toMatchObject({
        startingData: "DEMO_DATA",
      });
      expect(await settings.read(live.owner)).toMatchObject({
        data: { previewSettings: { liveCopy: false } },
      });
    }
  },
);

function settingsApi(live: SandboxLive, service: SandboxService | null = sandboxService(live)) {
  let refusal: unknown;
  const server = new ApolloServer<GraphqlContext>({
    formatError: (formatted, error) => {
      refusal = unwrapResolverError(error);
      return formatted;
    },
    typeDefs: readFileSync(new URL("../../../../schema.gen.graphql", import.meta.url), "utf8"),
    resolvers: createResolvers({
      release: live.dependencies.release,
      service,
      approvals: createBuildApprovals(live.dependencies),
    }),
  });
  onTestFinished(() => server.stop());
  async function execute(ctx: SecurityContext, query: string, variables?: Record<string, unknown>) {
    refusal = undefined;
    const result = await server.executeOperation(
      { query, variables },
      { contextValue: createGraphqlContext(ctx) },
    );
    assert(result.body.kind === "single");
    return result.body.singleResult;
  }
  return {
    get refusal() {
      return refusal;
    },
    read: (ctx: SecurityContext) => execute(ctx, readSettings),
    write: (ctx: SecurityContext, on: boolean) => execute(ctx, setSettings, { on }),
    async change(ctx: SecurityContext, on: boolean) {
      expect(await execute(ctx, setSettings, { on })).toMatchObject({
        data: { sandboxes: { setPreviewLiveCopy: { settings: { liveCopy: on } } } },
      });
    },
  };
}

function sandboxService(live: SandboxLive) {
  return createSandboxService({
    ...live.dependencies,
    copyLive: () => Promise.resolve({ bytes: 0 }),
  });
}
