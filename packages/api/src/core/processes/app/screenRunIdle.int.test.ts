import { sql } from "@getbroccoli/sdk/db";

import { assignedPageProcess, expect, screenRunProcess, SYSTEM, test } from "#test/support";

test("the idle sweep leaves a run with a to-do task unlocked while cancelling an unattended run", async ({
  orm,
  seed,
  transact,
}) => {
  let now = new Date("2026-12-01T10:00:00Z");
  const waiting = await assignedPageProcess(orm, seed, { now: () => now });
  const { id: taskRunId, taskId } = await waiting.handOff();
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let sweeping = false;
  const unattended = screenRunProcess(orm, waiting.starter, {
    now: () => now,
    transact: (work) =>
      transact(async (tx) => {
        const result = await work(tx);
        if (sweeping) {
          entered.resolve();
          await release.promise;
        }
        return result;
      }),
  });
  const idleId = await unattended.openReview();
  await unattended.answer(idleId, 2, "save");

  now = new Date("2026-12-03T10:00:00Z");
  sweeping = true;
  const sweep = unattended.service.cancelIdleRuns(SYSTEM);
  try {
    await Promise.race([entered.promise, sweep]);
    await expect
      .soft(orm.execute(sql`select id from process_runs where id = ${taskRunId} for update nowait`))
      .resolves.toMatchObject({ rows: [{ id: taskRunId }] });
  } finally {
    release.resolve();
    await sweep;
  }
  expect(await unattended.read(idleId)).toMatchObject({ status: "cancelled" });
  expect(await waiting.read(taskRunId)).toMatchObject({ status: "in_progress" });
  expect(await waiting.tasks.readTask(waiting.manager, taskId)).toMatchObject({ status: "to_do" });
});
