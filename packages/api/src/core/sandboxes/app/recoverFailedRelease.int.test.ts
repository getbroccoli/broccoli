import { randomUUID } from "node:crypto";
import { sql, type Orm } from "@getbroccoli/sdk/db";
import { onTestFinished, vi } from "vitest";

import {
  confirmedBuild,
  createEventBus,
  createLogger,
  expect,
  OWNER,
  seedBuildApproval,
  test,
  transactor,
} from "#test/support";
import { recoverFailedRelease, type RestoreResult } from "./recoverFailedRelease";

const TWO_HOURS_MS = 2 * 60 * 60_000;

test("waits for a restore however long it runs and leaves no timer once it ends", async ({
  orm,
}) => {
  const failed = await seedFailedActivation(orm);
  const restore = controlledRestore();

  const recovery = recover(orm, restore.run);
  await vi.waitFor(() => expect(restore.run).toHaveBeenCalled());
  await vi.advanceTimersByTimeAsync(TWO_HOURS_MS);

  expect(restore.signal()).toBeUndefined();
  expect(await isPending(recovery)).toBe(true);
  await orm.execute(sql`
    update module_builds set phase = 'RELEASE_FAILED', activation_order = null
    where id = ${failed.id}`);
  restore.settle({ outcome: "RESTORED" });
  await expect(recovery).resolves.toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});

test("leaves no timer once a restore fails", async ({ orm }) => {
  await seedFailedActivation(orm);
  const restore = controlledRestore();

  const recovery = recover(orm, restore.run);
  await vi.waitFor(() => expect(restore.run).toHaveBeenCalled());
  await vi.advanceTimersByTimeAsync(3 * 60_000);
  restore.fail(new Error("pg_restore stopped"));

  await expect(recovery).rejects.toThrow("pg_restore stopped");
  expect(vi.getTimerCount()).toBe(0);
});

function recover(orm: Orm, restore: ReturnType<typeof controlledRestore>["run"]) {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  onTestFinished(() => void vi.useRealTimers());
  const logger = createLogger("silent");
  const transact = transactor(orm, createEventBus(logger));
  return recoverFailedRelease({ transact, restore, logger });
}

/** A restore that runs until the test settles it, and shows any abort signal it was handed. */
function controlledRestore() {
  let settle!: (result: RestoreResult) => void;
  let fail!: (error: Error) => void;
  const result = new Promise<RestoreResult>((resolve, reject) => {
    settle = resolve;
    fail = reject;
  });
  const run = vi.fn<(...args: unknown[]) => Promise<RestoreResult>>(() => result);
  const signal = () => run.mock.calls[0]?.find((arg) => arg instanceof AbortSignal);
  return { run, settle, fail, signal };
}

async function isPending(promise: Promise<unknown>) {
  const pending = Symbol("pending");
  return (await Promise.race([promise, Promise.resolve(pending)])) === pending;
}

async function seedFailedActivation(orm: Orm) {
  const previous = await seedBuildApproval(orm, ["sha256:" + "b".repeat(64)], confirmedBuild(1n));
  return seedBuildApproval(orm, ["sha256:" + "c".repeat(64)], {
    releaseId: randomUUID(),
    phase: "RELEASE_FAILED",
    activationOrder: 2n,
    failure: "MIGRATION_FAILED",
    releaseRequestedBy: OWNER.user!.userId,
    releaseRequestedAt: new Date("2026-01-03T00:00:00Z"),
    baseReleasedBuildId: previous.id,
    baseBuildDigest: previous.buildDigest,
  });
}
