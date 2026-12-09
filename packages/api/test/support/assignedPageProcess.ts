import { assert } from "vitest";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { AssigneeRule } from "@getbroccoli/sdk/processes";

import { dispatch } from "./manualProcessFixtures";
import { saveStep, screenRunPerson, screenRunProcess } from "./screenRunActions";
import { taskService } from "./services";
import type { TestSeed } from "./testSeed";

/** Pick, review and hand the page to the manager. They can finish it or return it to the starter. */
export async function assignedPageProcess(
  orm: Orm,
  seed: TestSeed,
  {
    assignee = { kind: "subjects_manager" },
    now,
    transact,
  }: { assignee?: AssigneeRule; now?: () => Date; transact?: Transact } = {},
) {
  const starter = await screenRunPerson(orm, seed);
  const manager = await screenRunPerson(orm, seed, "manager@example.com");
  const subject = starter.user!.employeeId!;
  await seed.manager(subject, manager.user!.employeeId);
  const run = screenRunProcess(orm, starter, {
    processes: [
      { ...dispatch, subject: { recordType: "example" }, steps: assignedSteps(assignee) },
    ],
    now,
    transact,
  });
  const tasks = taskService(orm);
  const openReview = () => run.openReview(subject);
  const handOff = async () => {
    const id = await openReview();
    await run.answer(id, 2, "send");
    const holder = assignee.kind === "subject" ? starter : manager;
    const [task] = (await tasks.listMyTasks(holder)).needsYou;
    assert.isDefined(task, "Hand-off opens a task for the assigned employee");
    return { id, taskId: task.id };
  };
  return { ...run, starter, manager, subject, tasks, openReview, handOff };
}

function assignedSteps(assignee: AssigneeRule) {
  return [
    { key: "pick", kind: "page", page: "board", results: ["open"], values: { person: "/picked" } },
    { key: "review", kind: "page", page: "review", after: ["pick"], results: ["send", "save"] },
    { ...saveStep, key: "note" },
    {
      key: "approve",
      kind: "page",
      page: "board",
      assignee,
      after: [{ step: "review", when: { result: "send" } }, "note"],
      results: ["finish", "return", "delegate"],
      values: { person: "/picked" },
    },
    {
      ...saveStep,
      after: [{ step: "approve", when: { result: "finish" } }],
      action: { name: "test.note", params: { note: { $step: "approve.values.person" } } },
    },
    {
      key: "returned",
      kind: "page",
      page: "review",
      results: ["end"],
      after: [{ step: "approve", when: { result: "return" } }],
    },
    {
      key: "delegate",
      kind: "page",
      page: "review",
      assignee: { kind: "workspace_owner" },
      results: ["finish"],
      after: [{ step: "approve", when: { result: "delegate" } }],
    },
  ] as const;
}
