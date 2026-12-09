import { ormOf, sql } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { z } from "zod";

import {
  OWNER,
  SYSTEM,
  employeeServices,
  expect,
  expectBlockedBy,
  saveStep,
  screenRunPerson,
  screenRunProcess,
  test,
} from "#test/support";
import { processRepository } from "../db";

test("checks a later action's author before reading a selection or starting a transaction", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await screenRunPerson(orm, seed);
  const other = await seed.employee();
  const refusal = new Error("Only dispatchers may confirm");
  let transactions = 0;
  const confirm = {
    params: z.object({}),
    authorize: (author: SecurityContext) => {
      expect(author.user?.userId).toBe(person.user!.userId);
      throw refusal;
    },
    run: () => Promise.resolve(),
  };
  const run = screenRunProcess(orm, person, {
    changes: [
      saveStep,
      {
        ...saveStep,
        key: "confirm",
        after: ["save"],
        action: { name: "test.confirm", params: {} },
      },
    ],
    actions: { "test.confirm": confirm },
    transact: (work) => {
      transactions++;
      return transact(work);
    },
  });
  const id = await run.openReview(null, other.id);
  await expect(run.answer(id, 2, "save")).rejects.toBe(refusal);
  expect(transactions).toBe(0);
});

test("lets a reset take employment writes while a first save waits to retain a changed definition", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await screenRunPerson(orm, seed);
  const original = screenRunProcess(orm, person);
  const first = await original.openReview();
  await original.answer(first, 2, "save");
  const changed = screenRunProcess(orm, person, { changes: [{ ...saveStep, key: "revised" }] });
  const id = await changed.openReview();
  let save: Promise<unknown> | undefined;
  try {
    await transact(async (tx) => {
      await processRepository(tx).lockAllProcesses();
      const { rows } = await ormOf(tx).execute<{ pid: number }>(
        sql`select pg_backend_pid() as pid`,
      );
      save = changed.answer(id, 2, "save");
      await Promise.race([expectBlockedBy(orm, rows[0]!.pid), save]);
      await ormOf(tx).execute(sql`lock table employments in share row exclusive mode nowait`);
    });
  } finally {
    await save;
  }
  const runs = processRepository(orm);
  const old = await runs.findRun(first);
  const revised = await runs.findRun(id);
  expect(revised?.processId).toBe(old!.processId);
  expect(revised!.processVersionId).not.toBe(old!.processVersionId);
});

test("refuses a first save after the starter's employee was deleted", async ({ orm, seed }) => {
  const person = await screenRunPerson(orm, seed);
  const run = screenRunProcess(orm, person);
  const id = await run.openReview(null, null);
  await employeeServices(orm).deleteEmployee(OWNER, { id: person.user!.employeeId! });

  await expect(run.answer(id, 2, "save")).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "There is no such screen run.",
  });
  expect(await processRepository(orm).findRun(id)).toBeNull();
});

test("rolls back a changed process definition when its first save fails", async ({ orm, seed }) => {
  const person = await screenRunPerson(orm, seed);
  const original = screenRunProcess(orm, person);
  const first = await original.openReview();
  await original.answer(first, 2, "save");
  const { processId } = (await processRepository(orm).findRun(first))!;
  const changed = screenRunProcess(orm, person, {
    changes: [{ ...saveStep, key: "revised", action: { name: "test.refuse", params: {} } }],
    actions: {
      "test.refuse": { params: z.object({}), run: () => Promise.reject(new Error("Save refused")) },
    },
  });
  const id = await changed.openReview();
  await expect(changed.answer(id, 2, "save")).rejects.toThrow("Save refused");
  const { rows } = await orm.execute(
    sql`select version from process_versions where process_id = ${processId}`,
  );
  expect(rows).toEqual([{ version: 1 }]);
  expect(await processRepository(orm).findRun(id)).toBeNull();
});

test("stores a page-to-page result while another transaction holds employment writes", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await screenRunPerson(orm, seed);
  const run = screenRunProcess(orm, person, {
    transact: (work) =>
      transact(async (tx) => {
        await ormOf(tx).execute(sql`set local lock_timeout = '200ms'`);
        return work(tx);
      }),
  });
  const id = await run.openReview();
  await run.answer(id, 2, "save");
  await transact(async (tx) => {
    await ormOf(tx).execute(sql`lock table employments in share row exclusive mode`);
    expect(await run.answer(id, 4, "open")).toMatchObject({
      screenRun: { page: { visit: 5, stepKey: "review" } },
    });
  });
  expect((await run.read(id))?.visits.at(-1)).toMatchObject({ visit: 5, stepKey: "review" });
});

test("cancels the unlocked idle run and leaves the locked run for the next check", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await screenRunPerson(orm, seed);
  let now = new Date("2026-12-01T10:00:00Z");
  const run = screenRunProcess(orm, person, {
    now: () => now,
    transact: (work) =>
      transact(async (tx) => {
        await ormOf(tx).execute(sql`set local lock_timeout = '200ms'`);
        return work(tx);
      }),
  });
  const locked = await run.openReview();
  await run.answer(locked, 2, "save");
  const free = await run.openReview();
  await run.answer(free, 2, "save");
  now = new Date("2026-12-02T10:00:01Z");
  await transact(async (tx) => {
    await ormOf(tx).execute(sql`select id from process_runs where id = ${locked} for update`);
    expect(await run.service.cancelIdleRuns(SYSTEM)).toBe(1);
    expect((await run.read(free))?.status).toBe("cancelled");
    expect((await run.read(locked))?.status).toBe("in_progress");
  });
  expect(await run.service.cancelIdleRuns(SYSTEM)).toBe(1);
  expect((await run.read(locked))?.status).toBe("cancelled");
});
