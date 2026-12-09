import { sql } from "@getbroccoli/sdk/db";
import { dispatch, lockWait, expect, screenRunPerson, screenRunProcess, test } from "#test/support";

test("refuses a second close while cancellation is pending and permits a retry after failure", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await screenRunPerson(orm, seed);
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const failure = new Error("Cancellation failed");
  let cancelling = false;
  let attempts = 0;
  const run = screenRunProcess(orm, person, {
    transact: async (work) => {
      if (!cancelling) return transact(work);
      if (++attempts === 1) {
        entered.resolve();
        await release.promise;
      }
      throw failure;
    },
  });
  const id = await run.openReview();
  await run.answer(id, 2, "save");
  cancelling = true;
  const first = run.service.closeScreenRun(person, id);
  try {
    await Promise.race([entered.promise, first]);
    await expect.soft(run.service.closeScreenRun(person, id)).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "There is no such screen run.",
    });
    expect.soft(attempts).toBe(1);
    await expect.soft(run.answer(id, 4, "open")).rejects.toMatchObject({
      code: "CONFLICT",
      message: "This page has already been answered.",
    });
  } finally {
    cancelling = false;
    release.resolve();
    await expect(first).rejects.toBe(failure);
  }
  expect(await run.answer(id, 4, "open")).toMatchObject({ screenRun: { page: { visit: 5 } } });
  expect(await run.service.closeScreenRun(person, id)).toEqual({ closedScreenRunId: id });
  expect((await run.read(id))?.status).toBe("cancelled");
});

test.for(["close", "evict"] as const)(
  "%s of a never-stored run needs no transaction",
  async (operation, { orm, seed, transact }) => {
    const person = await screenRunPerson(orm, seed);
    let transactions = 0;
    const run = screenRunProcess(orm, person, {
      transact: (work) => {
        transactions++;
        return transact(work);
      },
    });
    const { id } = await run.start();
    if (operation === "close") {
      expect(await run.service.closeScreenRun(person, id)).toEqual({ closedScreenRunId: id });
    } else {
      for (let i = 0; i < 20; i++) await run.start();
      await expect(run.answer(id, 1, "open")).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    expect(transactions).toBe(0);
  },
);

test("opens the new run even when cancelling the stored run it evicts fails", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await screenRunPerson(orm, seed);
  let failCancel = false;
  const run = screenRunProcess(orm, person, {
    transact: (work) => {
      if (failCancel) throw new Error("Cannot cancel evicted run");
      return transact(work);
    },
  });
  const id = await run.openReview();
  await run.answer(id, 2, "save");
  for (let i = 0; i < 19; i++) await run.start();
  failCancel = true;
  const opened = await run.start();
  expect(opened.page).toMatchObject({ visit: 1, stepKey: "pick" });
  expect(opened.id).not.toBe(id);
  expect((await run.read(id))?.status).toBe("in_progress");
});

test("refuses a result on the open visit while its cancellation is pending", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await screenRunPerson(orm, seed);
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let holdClose = false;
  const run = screenRunProcess(orm, person, {
    transact: async (work) => {
      if (holdClose) {
        holdClose = false;
        entered.resolve();
        await release.promise;
      }
      return transact(work);
    },
  });
  const id = await run.openReview();
  await run.answer(id, 2, "save");
  holdClose = true;
  const closing = run.service.closeScreenRun(person, id);
  try {
    await Promise.race([entered.promise, closing]);
    await expect(run.answer(id, 4, "open")).rejects.toMatchObject({
      code: "CONFLICT",
      message: "This page has already been answered.",
    });
  } finally {
    release.resolve();
    await closing;
  }
});

test("accepts a result and a second close after the cancellation transaction fails", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await screenRunPerson(orm, seed);
  const failure = new Error("Cannot start the cancellation transaction");
  let failNext = false;
  const run = screenRunProcess(orm, person, {
    transact: (work) => {
      if (failNext) {
        failNext = false;
        throw failure;
      }
      return transact(work);
    },
  });
  const id = await run.openReview();
  await run.answer(id, 2, "save");
  failNext = true;
  await expect(run.service.closeScreenRun(person, id)).rejects.toBe(failure);
  expect((await run.read(id))?.status).toBe("in_progress");

  await expect.soft(run.answer(id, 4, "open")).resolves.toMatchObject({
    screenRun: { page: { visit: 5, stepKey: "review" } },
  });
  await expect
    .soft(run.service.closeScreenRun(person, id))
    .resolves.toEqual({ closedScreenRunId: id });
  expect((await run.read(id))?.status).toBe("cancelled");
});

test("closing a stored screen during hand-off leaves the new holder's task and visit open", async ({
  orm,
  seed,
  transact,
}) => {
  const starter = await screenRunPerson(orm, seed);
  const manager = await screenRunPerson(orm, seed, "manager@example.com");
  const subject = starter.user!.employeeId!;
  await seed.manager(subject, manager.user!.employeeId);
  const wait = lockWait(orm);
  let handOff = false;
  const run = screenRunProcess(orm, starter, {
    processes: [
      {
        ...dispatch,
        subject: { recordType: "example" },
        steps: [
          { kind: "page", key: "start", page: "review", results: ["save"] },
          {
            kind: "action",
            key: "note",
            after: ["start"],
            action: { name: "test.note", params: { note: "Saved" } },
          },
          { kind: "page", key: "review", after: ["note"], page: "review", results: ["send"] },
          {
            kind: "page",
            key: "approve",
            after: ["review"],
            page: "review",
            assignee: { kind: "subjects_manager" },
            results: ["done"],
          },
        ],
      },
    ],
    transact: (work) =>
      transact(async (tx) => {
        const result = await work(tx);
        if (handOff) {
          handOff = false;
          await wait.hold(tx);
        }
        return result;
      }),
  });
  const { id } = await run.start(subject);
  await run.answer(id, 1, "save");
  handOff = true;
  const results = await wait.during(run.answer(id, 3, "send"), () =>
    run.service.closeScreenRun(starter, id),
  );
  for (const result of results) if (result.status === "rejected") throw result.reason;
  const tasks = await orm.execute(sql`select id, status, assignee_employee_id from tasks`);
  const visits = await orm.execute(
    sql`select visit, task_id from process_run_visits where run_id = ${id} and step_key = 'approve' and result is null`,
  );
  expect(await run.read(id)).toMatchObject({ status: "in_progress" });
  expect(tasks.rows).toMatchObject([
    { status: "to_do", assignee_employee_id: manager.user!.employeeId },
  ]);
  expect(visits.rows).toEqual([{ visit: 4, task_id: tasks.rows[0]!.id }]);
});
