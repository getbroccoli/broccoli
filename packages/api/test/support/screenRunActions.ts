import { assert } from "vitest";
import { z } from "zod";
import { todayInUtc } from "@getbroccoli/sdk/dates";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type {
  ManualProcessDeclaration,
  PageDeclaration,
  ProcessActionRegistration,
  ProcessDeclaration,
  TriggeringEventRegistration,
} from "@getbroccoli/sdk/processes";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import { PrincipalSecurityContext, type SecurityContext } from "@getbroccoli/sdk/security";

import { checkManualProcesses, createManualProcessService } from "../../src/core/processes";
import { board, boardStep, dispatch } from "./manualProcessFixtures";
import {
  createPeopleAdapter,
  employeeDirectory,
  employeeRecordType,
} from "../../src/modules/employees";
import { employeeRepository } from "../../src/modules/employees/db";
import { createLogger } from "../../src/core/logger";
import { EXAMPLE_RECORD } from "./exampleRecord";
import { recordsHandle } from "./recordsHandle";
import { taskService } from "./services";
import { taskRecordType } from "../../src/core/tasks";
import { employeesHandle } from "./employeesHandle";
import type { TestSeed } from "./testSeed";
import { testTransactor } from "./testTransactor";

export const saveStep = {
  key: "save",
  kind: "action",
  after: [{ step: "review", when: { result: "save" } }],
  action: { name: "test.note", params: { note: { $step: "pick.values.person" } } },
} as const;
const pick = {
  ...boardStep,
  key: "pick",
  results: ["open", "finish", "change"],
  values: { person: "/picked" },
};
const review = {
  key: "review",
  kind: "page",
  page: "review",
  after: [{ step: "pick", when: { result: "open" } }],
  results: ["save", "back"],
} as const;
export const createStep = { ...saveStep, action: { name: "test.create", params: {} } };

export async function screenRunPerson(orm: Orm, seed: TestSeed, email = "person@example.com") {
  const user = await seed.user({ email });
  const employee = await seed.employee({ userId: user.id });
  return PrincipalSecurityContext.user(
    {
      userId: user.id,
      email: user.email,
      employeeId: employee.id,
      isOwner: false,
      permissionProfiles: ["EMPLOYEE"],
    },
    employeeDirectory(orm),
  );
}

/** A person picks a record, reviews it, then saves or goes back to pick another. */
export function screenRunProcess(
  orm: Orm,
  ctx: SecurityContext,
  {
    processes,
    pages,
    triggeringEvents = {},
    changes = [saveStep],
    actions = {},
    now,
    transact = testTransactor(orm),
  }: {
    processes?: readonly ProcessDeclaration[];
    pages?: readonly PageDeclaration[];
    triggeringEvents?: Record<string, TriggeringEventRegistration>;
    changes?: ManualProcessDeclaration["steps"];
    actions?: Readonly<Record<string, ProcessActionRegistration<unknown>>>;
    now?: () => Date;
    transact?: Transact;
  } = {},
) {
  const employees = employeesHandle(orm);
  const people = createPeopleAdapter({ employees });
  const employee = employeeRecordType(orm);
  const types = {
    task: taskRecordType(orm),
    example: {
      ...employee,
      processes: {
        ...employee.processes!,
        employeeFields: ["manager"],
        readEmployees: async (tx, id) => {
          const managers = await people.readManagersOn(tx, {
            employeeIds: [id],
            date: todayInUtc(),
          });
          return { manager: managers.get(id) ?? null };
        },
      },
      port: {
        object: "employee",
        label: "Example",
        labelPlural: "Examples",
        title: "title",
        fields: [
          { name: "title", label: "Title", kind: "text" },
          { name: "manager", label: "Manager", kind: "person" },
          { name: "notes", label: "Notes", kind: "markdown" },
        ],
        list: () => {
          throw new Error("The screen run reads a selection by id");
        },
        read: async (viewer, ids) => {
          const visible = ids.filter((id) => viewer.isSystem || id === viewer.user?.employeeId);
          const people = await employeeRepository(orm).findByIds(visible);
          return new Map(
            people.map(({ id, firstName }) => [
              id,
              { id, title: firstName, values: { title: firstName } },
            ]),
          );
        },
      },
    },
  } satisfies RecordTypeRegistry;
  const recordTypes: RecordTypeRegistry = {
    ...types,
    employee: { ...employee, port: types.example.port },
  };
  const last = changes.at(-1);
  const steps = [
    { ...pick, after: [{ step: "review", when: { result: "back" } }, ...(last ? [last.key] : [])] },
    review,
    ...changes,
  ];
  const note: ProcessActionRegistration<{ note: string | null }> = {
    params: z.object({ note: z.string().nullable() }),
    run: async (system, tx, { author, cause, params }) => {
      system.requireSystem();
      await recordsHandle(orm)
        .trusted(tx)
        .appendHistory(author, {
          recordType: "example",
          operation: "UPDATED",
          cause,
          records: [
            {
              recordId: EXAMPLE_RECORD.recordId,
              changes: [{ field: "title", oldValue: "", newValue: params.note }],
            },
          ],
        });
    },
  };
  const create: ProcessActionRegistration<Record<string, never>> = {
    creates: "task",
    params: z.object({}),
    run: async (system, tx, { author }) => {
      const task = await taskService(orm).createTask(system, tx, {
        type: "test_to_do",
        title: "Follow up",
        assigneeEmployeeId: author.user!.employeeId!,
      });
      return { createdRecord: { recordType: "task", recordId: task.id } };
    },
  };
  const registrations = { "test.note": note, "test.create": create, ...actions };
  const declarations = processes ?? [{ ...dispatch, subject: { recordType: "example" }, steps }];
  const module = {
    id: "example",
    dependsOn: [],
    recordTypes,
    ...(pages ? { processes: declarations, pages } : examplePages(declarations)),
  };
  const service = createManualProcessService({
    orm,
    transact,
    actions: registrations,
    employees,
    people,
    tasks: taskService(orm, { transact }),
    triggeringEvents,
    processes: checkManualProcesses([module], registrations, triggeringEvents),
    recordTypes: () => recordTypes,
    logger: createLogger("silent"),
    now,
  });
  const startMove = (recordId: string | null = null) =>
    service.startScreenRun(ctx, { moduleId: "example", processKey: "dispatch", recordId });
  const start = async (recordId: string | null = null) => {
    const { screenRun } = await startMove(recordId);
    assert.exists(screenRun, "The first page opens for the starter");
    return screenRun;
  };
  const answer = (screenRunId: string, visit: number, result: string, state: unknown = {}) =>
    service.submitScreenRunResult(ctx, { screenRunId, visit, result, state });
  const openReview = async (
    recordId: string | null = null,
    picked: string | null = ctx.user!.employeeId,
  ) => {
    const { id } = await start(recordId);
    await answer(id, 1, "open", { picked });
    return id;
  };
  return {
    service,
    start,
    startMove,
    answer,
    openReview,
    read: (id: string) => service.readManualProcessRun(ctx, id),
  };
}

/** The shared fixture pages, with a separate result control for each step in a hand-off. */
function examplePages(processes: readonly ProcessDeclaration[]) {
  const pages = [examplePage("board", "board"), examplePage("review", "review")];
  const declarations = processes.map((process) => {
    if (!process.steps.some((step) => step.kind === "page" && step.assignee)) return process;
    const steps = process.steps.map((step) => {
      if (step.kind !== "page" || (step.page !== "board" && step.page !== "review")) return step;
      const code = step.results?.[0];
      if (!code) return step;
      const id = `${process.key}-${step.key}`;
      pages.push(examplePage(step.page, id, code));
      return { ...step, page: id };
    });
    return { ...process, steps };
  });
  return { processes: declarations, pages };
}

function examplePage(template: "board" | "review", id: string, code?: string): PageDeclaration {
  const result = code && { action: "result", params: { code } };
  if (template === "board") {
    return {
      ...board({
        type: "RecordList",
        props: { recordType: "example", columns: ["title"], selection: { $bindState: "/picked" } },
        ...(result && { on: { select: result } }),
      }),
      id,
    };
  }
  const button = {
    type: "Button",
    props: { label: code ?? "Back" },
    ...(result && { on: { press: result } }),
  };
  return {
    id,
    title: "Review",
    catalog: board().catalog,
    spec: { root: "back", elements: { back: button } },
  };
}
