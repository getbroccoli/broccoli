import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { PrincipalSecurityContext, type SecurityContext } from "@getbroccoli/sdk/security";
import {
  ADMIN,
  emptyEmployeeDirectory,
  expect,
  sandboxTest as test,
  type SandboxLive,
} from "#test/support";
import { sandboxRuns } from "../db";

const actions = [
  "startStored",
  "update",
  "reset",
  "requestReview",
  "openTicket",
  "stop",
  "delete",
  "status",
  "end",
  "readRun",
] as const;
const origin = () => Promise.resolve("https://hr.example.com");

test.for(["startStored", "update", "reset", "requestReview"] as const)(
  "the owner's session cannot use %s on an agent sandbox",
  async (action, { live }) => {
    const ids = await live.start();
    await expect(useSandbox(action, live, live.owner, ids)).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "This is an agent's sandbox; only that agent restarts or changes it.",
    });
  },
);

test.for(actions)(
  "%s hides the old sandbox from the same person's new connection",
  async (action, { live }) => {
    const ids = await live.start();
    await expect(
      useSandbox(
        action,
        live,
        PrincipalSecurityContext.user(live.owner.user!, emptyEmployeeDirectory, {
          agentConnection: { ...live.agent.agentConnection!, id: randomUUID() },
        }),
        ids,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: ["end", "readRun"].includes(action)
        ? "This sandbox run doesn't exist."
        : "This sandbox doesn't exist.",
    });
  },
);

test.for(["update", "stop", "requestReview", "openTicket", "end", "readRun"] as const)(
  "%s requires the caller to own the current run as well as the sandbox",
  async (action, { live, orm }) => {
    const { sandboxId, runId } = await live.start();
    await live.end(runId);
    const current = await live.service.startStored(live.agent, { sandboxId });
    await orm
      .update(sandboxRuns)
      .set({ viaAgentConnection: randomUUID() })
      .where(eq(sandboxRuns.id, current.runId));

    await expect(useSandbox(action, live, live.agent, current)).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: ["end", "readRun"].includes(action)
        ? "This sandbox run doesn't exist."
        : "This sandbox doesn't exist.",
    });
  },
);

test.for(["another identity", "non-owner", "read-only"] as const)(
  "every sandbox operation refuses %s",
  async (who, { live }) => {
    const ids = await live.start();
    const ctx =
      who === "non-owner"
        ? ADMIN
        : PrincipalSecurityContext.user(
            live.owner.user!,
            emptyEmployeeDirectory,
            who === "another identity"
              ? { actor: ADMIN.user, agentConnection: live.agent.agentConnection }
              : {
                  agentConnection: {
                    id: live.agent.agentConnection!.id,
                    scopes: new Set(["broccoli:read"]),
                  },
                },
          );
    const message =
      who === "non-owner"
        ? "Only the owner can develop modules."
        : who === "another identity"
          ? "Stop acting as someone else to do this."
          : "Allow your agent to change things in Broccoli first.";
    for (const action of actions) {
      await expect(useSandbox(action, live, ctx, ids), action).rejects.toMatchObject({
        code: "FORBIDDEN",
        message,
      });
    }
    await expect(live.service.listPackages(ctx)).rejects.toMatchObject({
      code: "FORBIDDEN",
      message,
    });
  },
);

test("a write-scoped non-owner is refused review of an unknown sandbox", async ({
  live,
  transact,
}) => {
  const ctx = PrincipalSecurityContext.user(ADMIN.user!, emptyEmployeeDirectory, {
    agentConnection: live.agent.agentConnection,
  });
  await expect(
    transact((tx) => live.service.requestReview(ctx, tx, { sandboxId: randomUUID() })),
  ).rejects.toMatchObject({ code: "FORBIDDEN", message: "Only the owner can develop modules." });
});

function useSandbox(
  action: (typeof actions)[number],
  live: SandboxLive,
  ctx: SecurityContext,
  { sandboxId, runId }: { sandboxId: string; runId: string },
): Promise<unknown> {
  const service = live.service;
  if (action === "end") return service.end(ctx, { runId, reason: "STOPPED_BY_PERSON" });
  if (action === "readRun") return service.readRun(ctx, runId, origin);
  if (action === "openTicket") return service.openTicket(ctx, { sandboxId }, origin);
  if (action === "requestReview")
    return live.dependencies.transact((tx) => service.requestReview(ctx, tx, { sandboxId }));
  if (action === "update") return service.update(ctx, { sandboxId, packageIds: [] });
  return service[action](ctx, { sandboxId });
}
