import { eq, sql } from "drizzle-orm";
import {
  callMcpTool,
  expect,
  sandboxAgentTest as test,
  sandboxRuns,
  SYSTEM,
  type SandboxLive,
  type TestEnv,
} from "#test/support";

test("a review appears in the owner's tasks with the build, literal note and run in its history", async ({
  env,
  slotAgent,
  live,
  orm,
}) => {
  const { id } = await env.seed.employee({ userId: slotAgent.user.id });
  const run = await startDemo(env, slotAgent.accessToken);
  await ready(live, run.runId);
  const [stored] = await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, run.runId));
  const note = "Please check <service> & depot.\nSecond line.";

  const response = await callMcpTool(env, slotAgent.accessToken, "sandbox_request_review", {
    sandboxId: run.sandboxId,
    note,
  });

  const { result } = (await response.json()) as {
    result: { structuredContent: { taskId: string } };
  };
  expect(result.structuredContent).toEqual({ taskId: expect.any(String) as string });
  const tasks = await slotAgent.browser.graphql(`{ myTasks { needsYou {
    id type status title description assignee { id } history { edges { node { cause { kind ref } } } }
  } } }`);
  expect(await tasks.json()).toEqual({
    data: {
      myTasks: {
        needsYou: [
          {
            id: result.structuredContent.taskId,
            type: "SANDBOX_REVIEW_TO_DO",
            status: "TO_DO",
            title: "Review the sandbox build of Review demo",
            assignee: { id },
            description: [
              `Broccoli ${stored!.build.release}`,
              `Build ${stored!.buildDigest}`,
              `Run ${stored!.id}`,
              `Note from the agent: ${note}`,
            ].join("\n"),
            history: {
              edges: [{ node: { cause: { kind: "SANDBOX_REVIEW_REQUESTED", ref: run.runId } } }],
            },
          },
        ],
      },
    },
  });
});

test.for(["preparing", "ended", "owner without a person record"] as const)(
  "refuses review for %s without creating a task",
  async (kind, { env, slotAgent, live, orm }) => {
    if (kind !== "owner without a person record")
      await env.seed.employee({ userId: slotAgent.user.id });
    const { runId, sandboxId } = await startDemo(env, slotAgent.accessToken);
    if (kind === "ended") await live.service.stop(live.owner, { sandboxId });
    if (kind === "owner without a person record") await ready(live, runId);
    const before = (await orm.execute(sql`select id from tasks order by id`)).rows;

    const response = await callMcpTool(env, slotAgent.accessToken, "sandbox_request_review", {
      sandboxId,
    });

    expect(await response.json()).toMatchObject({
      result: {
        isError: true,
        _meta: { "broccoli/errorCode": "CONFLICT" },
        content: [
          {
            type: "text",
            text:
              kind === "owner without a person record"
                ? "The owner needs a person record in Broccoli to receive review requests."
                : "Start the sandbox and let it get ready before asking for review.",
          },
        ],
      },
    });
    expect((await orm.execute(sql`select id from tasks order by id`)).rows).toEqual(before);
  },
);

test("an open review request shows on the owner's sandboxes overview with its sandbox", async ({
  env,
  slotAgent,
  live,
}) => {
  await env.seed.employee({ userId: slotAgent.user.id });
  const run = await startDemo(env, slotAgent.accessToken);
  await ready(live, run.runId);

  const taskId = await requestReview(env, slotAgent.accessToken, run.sandboxId);

  const overview = await slotAgent.browser.graphql(reviewRequests);
  expect(await overview.json()).toEqual({
    data: {
      sandboxes: {
        reviewRequests: [
          { id: taskId, requestedAt: expect.any(String) as string, sandbox: { id: run.sandboxId } },
        ],
      },
    },
  });
});

test("a review request leaves the sandboxes overview once its task is done", async ({
  env,
  slotAgent,
  live,
}) => {
  await env.seed.employee({ userId: slotAgent.user.id });
  const run = await startDemo(env, slotAgent.accessToken);
  await ready(live, run.runId);
  const taskId = await requestReview(env, slotAgent.accessToken, run.sandboxId);

  const done = await slotAgent.browser.graphql(
    `mutation($id: ID!) { tasks { markDone(input: {id: $id}) { error { __typename } } } }`,
    { id: taskId },
  );

  expect(await done.json()).toEqual({ data: { tasks: { markDone: { error: null } } } });
  const overview = await slotAgent.browser.graphql(reviewRequests);
  expect(await overview.json()).toEqual({ data: { sandboxes: { reviewRequests: [] } } });
});

async function startDemo(env: TestEnv, token: string) {
  const response = await callMcpTool(env, token, "sandbox_start", {
    name: "Review demo",
    packageIds: [],
  });
  const { result } = (await response.json()) as {
    result: { structuredContent: { runId: string; sandboxId: string; state: string } };
  };
  expect(result.structuredContent.state).toBe("PREPARING");
  return result.structuredContent;
}

async function ready(live: SandboxLive, runId: string) {
  await live.prepare(runId);
  const run = await live.control.claim(SYSTEM, "AGENT");
  expect(run?.id).toBe(runId);
  expect(
    await live.control.reportRunState(SYSTEM, run!.credential, {
      state: "READY",
      journals: [{ journal: "release_journal", applied: 12 }],
    }),
  ).toBe(true);
}

const reviewRequests = "{ sandboxes { reviewRequests { id requestedAt sandbox { id } } } }";

async function requestReview(env: TestEnv, token: string, sandboxId: string) {
  const response = await callMcpTool(env, token, "sandbox_request_review", { sandboxId });
  const { result } = (await response.json()) as {
    result: { structuredContent: { taskId: string } };
  };
  return result.structuredContent.taskId;
}
