import { assert } from "vitest";
import type { Orm } from "@getbroccoli/sdk/db";

import { board, dispatch } from "./manualProcessFixtures";
import { screenRunPerson, screenRunProcess } from "./screenRunActions";
import { taskService } from "./services";
import type { TestSeed } from "./testSeed";

/** Each person selects their own record before the task returns to the starter. */
export async function selectionTask(orm: Orm, seed: TestSeed) {
  const starter = await screenRunPerson(orm, seed);
  const holder = await screenRunPerson(orm, seed, "holder@example.com");
  const subject = starter.user!.employeeId!;
  await seed.manager(subject, holder.user!.employeeId);
  const pick = {
    kind: "page",
    key: "pick",
    page: "board",
    results: ["next"],
    values: { person: "/form/manager" },
  } as const;
  const process = {
    ...dispatch,
    subject: { recordType: "example" },
    steps: [
      pick,
      { ...pick, key: "review", after: ["pick"], assignee: { kind: "subjects_manager" } },
      { ...pick, key: "returned", after: ["review"] },
    ],
  } as const;
  function build(field: unknown) {
    const page = {
      ...board(),
      title: "Choose",
      spec: {
        root: "page",
        elements: {
          page: { type: "Page", props: { title: "Choose" }, children: ["field", "next"] },
          field,
          next: {
            type: "Button",
            props: { label: "Next" },
            on: { press: { action: "result", params: { code: "next" } } },
          },
        },
      },
    };
    return screenRunProcess(orm, starter, { processes: [process], pages: [page] });
  }
  const original = build({
    type: "RecordList",
    props: {
      recordType: "example",
      columns: ["title"],
      selection: { $bindState: "/form/manager" },
    },
  });
  const { id } = await original.start(subject);
  await original.answer(id, 1, "next", { form: { manager: subject } });
  const tasks = taskService(orm);
  const [task] = (await tasks.listMyTasks(holder)).needsYou;
  assert.exists(task);
  await original.service.submitTaskPageResult(holder, {
    taskId: task.id,
    visit: 2,
    result: "next",
    state: { form: { manager: holder.user!.employeeId } },
  });
  const [returned] = (await tasks.listMyTasks(starter)).needsYou;
  assert.exists(returned);
  return {
    id,
    starter,
    subject,
    taskId: returned.id,
    original,
    withForm: () =>
      build({
        type: "RecordForm",
        props: {
          recordType: "example",
          recordId: { $state: "/run/subject" },
          fields: ["manager"],
          state: { $bindState: "/form" },
        },
      }),
  };
}
