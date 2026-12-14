import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { PrincipalSecurityContext, type SecurityContext } from "@getbroccoli/sdk/security";
import {
  ADMIN,
  createSandboxService,
  emptyEmployeeDirectory,
  expect,
  sandboxTest as test,
  type SandboxLive,
} from "#test/support";
import { createSandboxReadoutService } from "./sandboxReadoutService";
import { sandboxRuns } from "../db";

const actions = [
  "startStored",
  "update",
  "reset",
  "requestReview",
  "openTicket",
  "signIn",
  "stop",
  "delete",
  "status",
  "end",
  "readRun",
] as const;
const origin = () => Promise.resolve("https://hr.example.com");

test.for(["update", "reset", "requestReview"] as const)(
  "the owner's session cannot use %s on an agent sandbox",
  async (action, { live }) => {
    const ids = await live.start();
    await expect(useSandbox(action, live, live.owner, ids)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  },
);

const agentActions = [...actions, "logs", "mail", "call"] as const;

test.for(agentActions)(
  "%s hides the preview from another person's agent",
  async (action, { live, seed }) => {
    const ids = await live.start();
    const person = { ...live.owner.user!, userId: randomUUID(), email: "avery.stone@example.com" };
    const { connectionId } = await seed.agentConnection({ userId: person.userId });
    const agent = PrincipalSecurityContext.user(person, emptyEmployeeDirectory, {
      agentConnection: { ...live.agent.agentConnection!, id: connectionId },
    });
    await expect(useSandbox(action, live, agent, ids)).rejects.toMatchObject({ code: "NOT_FOUND" });
  },
);

test.for(["update", "sign in"] as const)(
  "a reconnected agent can %s on its person's preview",
  async (action, { live, orm, seed }) => {
    const { sandboxId, runId } = await live.start();
    await orm.update(sandboxRuns).set({ state: "READY" }).where(eq(sandboxRuns.id, runId));
    const { connectionId } = await seed.agentConnection({ userId: live.owner.user!.userId });
    const agent = PrincipalSecurityContext.user(live.owner.user!, emptyEmployeeDirectory, {
      agentConnection: { ...live.agent.agentConnection!, id: connectionId },
    });
    if (action === "update") {
      expect(await live.service.update(agent, { sandboxId, packageIds: [] })).toMatchObject({
        sandboxId,
        state: "PREPARING",
      });
    } else {
      expect(
        (await live.service.openSampleTicket(agent, { runId, personName: "Avery Stone" }, origin))
          .url,
      ).toContain("/sign-in#");
    }
  },
);

test("refuses a sample sign-in link while the ready run's origin is not serving", async ({
  live,
  orm,
}) => {
  const { runId } = await live.start();
  await orm.update(sandboxRuns).set({ state: "READY" }).where(eq(sandboxRuns.id, runId));
  const service = createSandboxService({
    ...live.dependencies,
    runServing: () => Promise.resolve(false),
  });

  await expect(
    service.openSampleTicket(live.agent, { runId, personName: "Avery Stone" }, origin),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "The preview is still starting. Try again in a moment.",
  });
});

test("the database refuses a slot other than the agent slot", async ({ live, orm }) => {
  const { sandboxId } = await live.start();
  await expect(
    orm.execute(sql`insert into sandboxes (id, name, created_by, slot, build, build_digest, starting_data, secrets, last_used_at)
    select gen_random_uuid(), name, 'another-person', 'PEOPLE', build, build_digest, starting_data, secrets, last_used_at from sandboxes where id = ${sandboxId}`),
  ).rejects.toMatchObject({ cause: { code: "23514", constraint: "sandboxes_slot_known" } });
});

test("a person without owner rights cannot restart a stopped preview", async ({ live }) => {
  const { sandboxId, runId } = await live.start();
  await live.end(runId);
  await expect(live.service.startStored(ADMIN, { sandboxId })).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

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
    for (const action of actions.filter((action) => action !== "signIn")) {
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
  action: (typeof agentActions)[number],
  live: SandboxLive,
  ctx: SecurityContext,
  { sandboxId, runId }: { sandboxId: string; runId: string },
): Promise<unknown> {
  const service = live.service;
  if (action === "logs" || action === "mail" || action === "call") {
    const readouts = createSandboxReadoutService({
      ...live.dependencies,
      readouts: {
        transportFor: () => ({ get: () => Promise.reject(new Error("Unexpected read")) }),
      },
    });
    const page = { runId, before: null, limit: 10 };
    if (action === "mail") return readouts.readMail(ctx, page);
    if (action === "logs") return readouts.readLogs(ctx, { ...page, since: null, minLevel: null });
    return readouts.callGraphql(
      ctx,
      { runId, personName: "Avery Stone", query: "{ me { isOwner } }" },
      service.sampleTicket,
    );
  }
  if (action === "end") return service.end(ctx, { runId, reason: "STOPPED_BY_PERSON" });
  if (action === "readRun") return service.readRun(ctx, runId, origin);
  if (action === "signIn")
    return service.openSampleTicket(ctx, { runId, personName: "Avery Stone" }, origin);
  if (action === "openTicket") return service.openTicket(ctx, { sandboxId }, origin);
  if (action === "requestReview")
    return live.dependencies.transact((tx) => service.requestReview(ctx, tx, { sandboxId }));
  if (action === "update") return service.update(ctx, { sandboxId, packageIds: [] });
  return service[action](ctx, { sandboxId });
}
