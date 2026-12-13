import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Orm } from "@getbroccoli/sdk/db";
import { demoSandbox, expect, sandboxTest as test, type SandboxLive } from "#test/support";

import { sandboxes, sandboxRuns } from "../db";

const busy = { code: "CONFLICT", message: "The agent slot is busy; stop its sandbox first." };

test("a restart takes the slot from a failed run the caller may stop", async ({ live, orm }) => {
  const { first, otherRunId } = await failedRunHeldByAnotherPerson(live, orm);

  const next = await live.service.startStored(live.owner, { sandboxId: first.sandboxId });

  expect(next.state).toBe("PREPARING");
  expect(await runRows(orm, otherRunId)).toEqual([
    { state: "ENDED", endedAt: expect.any(Date) as Date, endReason: "SLOT_TAKEN" },
  ]);
});

test("a stored sandbox restart ends its own failed run", async ({ live, orm }) => {
  const failed = await live.start();
  await orm.update(sandboxRuns).set({ state: "FAILED" }).where(eq(sandboxRuns.id, failed.runId));

  const next = await live.service.startStored(live.agent, { sandboxId: failed.sandboxId });

  expect(next.state).toBe("PREPARING");
  expect(await runRows(orm, failed.runId)).toEqual([
    { state: "ENDED", endedAt: expect.any(Date) as Date, endReason: "SLOT_TAKEN" },
  ]);
});

test("a failed run the agent may not stop still holds the slot", async ({ live, orm }) => {
  const { otherRunId } = await failedRunHeldByAnotherPerson(live, orm);

  await expect(live.service.start(live.agent, demoSandbox)).rejects.toMatchObject(busy);

  expect(await runRows(orm, otherRunId)).toEqual([
    { state: "FAILED", endedAt: null, endReason: null },
  ]);
});

/**
 * This agent's preview with its run ended, and another person's sandbox holding the slot with a run
 * that failed without ending, as a failed preparation can leave it.
 */
async function failedRunHeldByAnotherPerson(live: SandboxLive, orm: Orm) {
  const first = await live.start();
  await live.end(first.runId);
  const [sandbox] = await orm.select().from(sandboxes).where(eq(sandboxes.id, first.sandboxId));
  const [run] = await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, first.runId));
  const otherSandboxId = randomUUID();
  const otherRunId = randomUUID();
  await orm.insert(sandboxes).values({ ...sandbox!, id: otherSandboxId, createdBy: randomUUID() });
  await orm.insert(sandboxRuns).values({
    ...run!,
    id: otherRunId,
    sandboxId: otherSandboxId,
    state: "FAILED",
    startedAt: new Date("2026-01-01T00:00:00Z"),
    endedAt: null,
    endReason: null,
    credentialHash: null,
  });
  return { first, otherRunId };
}

async function runRows(orm: Orm, runId: string) {
  return orm
    .select({
      state: sandboxRuns.state,
      endedAt: sandboxRuns.endedAt,
      endReason: sandboxRuns.endReason,
    })
    .from(sandboxRuns)
    .where(eq(sandboxRuns.id, runId));
}
