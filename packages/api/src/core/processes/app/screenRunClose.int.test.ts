import { expect, screenRunPerson, screenRunProcess, test } from "#test/support";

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
