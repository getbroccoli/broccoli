import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Orm } from "@getbroccoli/sdk/db";
import { expect, sandboxTest as test, type SandboxLive } from "#test/support";

import { sandboxes, sandboxRuns } from "../db";

test.for(["owner", "agent"] as const)(
  "a restart by the %s takes the slot from another person's failed run",
  async (caller, { live, orm }) => {
    const { first, otherRunId } = await failedRunHeldByAnotherPerson(live, orm);

    const next = await live.service.startStored(live[caller], { sandboxId: first.sandboxId });

    expect(next.state).toBe("PREPARING");
    expect(await runRows(orm, otherRunId)).toEqual([
      { state: "ENDED", endedAt: expect.any(Date) as Date, endReason: "SLOT_TAKEN" },
    ]);
  },
);

test("a stored sandbox restart ends its own failed run", async ({ live, orm }) => {
  const failed = await live.start();
  await orm.update(sandboxRuns).set({ state: "FAILED" }).where(eq(sandboxRuns.id, failed.runId));

  const next = await live.service.startStored(live.agent, { sandboxId: failed.sandboxId });

  expect(next.state).toBe("PREPARING");
  expect(await runRows(orm, failed.runId)).toEqual([
    { state: "ENDED", endedAt: expect.any(Date) as Date, endReason: "SLOT_TAKEN" },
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
