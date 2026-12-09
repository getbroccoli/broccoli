import { assert } from "vitest";
import type { ManualProcessDeclaration } from "@getbroccoli/sdk/processes";
import type { Orm } from "@getbroccoli/sdk/db";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import { employeeDirectory } from "../../src/modules/employees";
import { board, dispatch, resultPage } from "./manualProcessFixtures";
import { screenRunProcess, createStep } from "./screenRunActions";
import { taskService } from "./services";
import type { TestSeed } from "./testSeed";

const returnProcess = {
  ...dispatch,
  subject: undefined,
  steps: [
    { kind: "page", key: "start", page: "start", results: ["send"] },
    {
      kind: "page",
      key: "pick",
      page: "board",
      after: ["start"],
      assignee: { kind: "workspace_owner" },
      results: ["return"],
      values: { person: "/picked" },
    },
    { ...createStep, key: "create", after: ["pick"] },
    {
      kind: "page",
      key: "returned",
      page: "review",
      after: ["create"],
      results: ["finish", "next"],
    },
    {
      kind: "action",
      key: "finish",
      after: [{ step: "returned", when: { result: "finish" } }],
      action: { name: "test.note", params: { note: "Finished" } },
    },
    {
      kind: "page",
      key: "next",
      page: "next",
      after: [{ step: "returned", when: { result: "next" } }],
      results: ["finish"],
    },
  ],
} as const;

export async function noEmployeeHandOff(orm: Orm, seed: TestSeed) {
  const directory = employeeDirectory(orm);
  const user = await seed.user({ email: "starter@example.com" });
  const starter = PrincipalSecurityContext.user(
    {
      userId: user.id,
      email: user.email,
      isOwner: false,
      employeeId: null,
      permissionProfiles: ["EMPLOYEE"],
    },
    directory,
  );
  const owner = await seed.owner();
  const employee = await seed.employee({ userId: owner.user!.userId });
  const holder = PrincipalSecurityContext.user(
    { ...owner.user!, employeeId: employee.id },
    directory,
  );
  const pages = [
    board({
      type: "RecordList",
      props: { recordType: "example", columns: ["title"], selection: { $bindState: "/picked" } },
      on: { select: { action: "result", params: { code: "return" } } },
    }),
    resultPage("start", "send"),
    resultPage("review", "finish", "next"),
    resultPage("next", "finish"),
  ];
  const build = (declaration: ManualProcessDeclaration = returnProcess) =>
    screenRunProcess(orm, starter, { processes: [declaration], pages });
  const run = build();
  const { id } = await run.start();
  await run.answer(id, 1, "send");
  const [task] = (await taskService(orm).listMyTasks(holder)).needsYou;
  assert.isDefined(task, "Hand-off creates the owner's page task");
  const returnPage = () =>
    run.service.submitTaskPageResult(holder, {
      taskId: task.id,
      visit: 2,
      result: "return",
      state: { picked: employee.id },
    });
  return {
    ...run,
    build,
    declaration: returnProcess,
    id,
    starter,
    holder,
    taskId: task.id,
    returnPage,
  };
}
