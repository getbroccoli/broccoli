import { sql } from "drizzle-orm";
import {
  callMcpTool,
  expect,
  sandboxAgentTest as test,
  SYSTEM,
  type SandboxLive,
  type TestEnv,
} from "#test/support";

test("a review appears in the owner's tasks with the preview name, the note's first line and run in its history", async ({
  env,
  slotAgent,
  live,
}) => {
  const { id } = await env.seed.employee({ userId: slotAgent.user.id });
  const run = await startDemo(env, slotAgent.accessToken);
  await ready(live, run.runId);
  const note = "Please check <service> & depot.\nSecond line.";

  const response = await callMcpTool(env, slotAgent.accessToken, "sandbox_request_review", {
    sandboxId: run.sandboxId,
    note,
  });

  const { result } = (await response.json()) as {
    result: { structuredContent: { taskId: string } };
  };
  expect(result.structuredContent).toEqual({
    taskId: expect.any(String) as string,
    restartingOnLiveCopy: false,
    studioUrl: `${env.url}/settings/studio`,
  });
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
            title: "Try Review demo in Studio",
            assignee: { id },
            description:
              "Your agent's changes are ready to try.\nNote from the agent: Please check <service> & depot.",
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
      note: "Adds the depot list.",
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

async function startDemo(env: TestEnv, token: string) {
  const response = await callMcpTool(env, token, "sandbox_start", {
    name: "Review demo",
    startingData: "DEMO_DATA",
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
