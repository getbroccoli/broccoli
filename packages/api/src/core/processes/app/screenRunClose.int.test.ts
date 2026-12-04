import { expect, screenRunPerson, screenRunProcess, test } from "#test/support";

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
