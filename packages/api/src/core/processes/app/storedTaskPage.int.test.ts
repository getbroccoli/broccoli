import { dispatch, expect, screenRunPerson, screenRunProcess, saveStep, test } from "#test/support";

test.for(["read", "answer"] as const)(
  "a changed declaration refuses a task page %s",
  async (operation, { orm, seed }) => {
    const starter = await screenRunPerson(orm, seed);
    const page = {
      kind: "page",
      key: "review",
      page: "review",
      results: ["finish"],
      assignee: { kind: "subject" },
    } as const;
    const process = { ...dispatch, subject: { recordType: "example" }, steps: [page] };
    const original = screenRunProcess(orm, starter, { processes: [process] });
    const { nextTaskId } = await original.startMove(starter.user!.employeeId);
    expect(nextTaskId).toBeTruthy();
    const revised = { ...process, steps: [{ ...page, results: ["finish", "stop"] }] };
    const { service } = screenRunProcess(orm, starter, { processes: [revised] });
    if (operation === "read") expect(await service.readTaskPage(starter, nextTaskId!)).toBeNull();
    else
      await expect(
        service.submitTaskPageResult(starter, {
          taskId: nextTaskId!,
          visit: 1,
          result: "finish",
          state: {},
        }),
      ).rejects.toMatchObject({
        code: "CONFLICT",
        message: "This process has changed since this page was given.",
      });
  },
);

test("a stored run cannot resume against a changed declaration", async ({ orm, seed }) => {
  const starter = await screenRunPerson(orm, seed);
  const original = screenRunProcess(orm, starter);
  const id = await original.openReview();
  await original.answer(id, 2, "save");
  const input = { moduleId: "example", processKey: "dispatch", id };
  const same = screenRunProcess(orm, starter);
  expect(await same.service.resumeScreenRun(starter, input)).toMatchObject({ screenRun: { id } });

  const revised = { ...saveStep, action: { name: "test.note", params: { note: "Revised" } } };
  const rebuilt = screenRunProcess(orm, starter, { changes: [revised] });
  await expect(rebuilt.service.resumeScreenRun(starter, input)).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "There is no such screen run.",
  });
});
