import { sql } from "drizzle-orm";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import { ormOf, type Orm } from "@getbroccoli/sdk/db";

import type { ProcessRunDetails } from "../../src/core/processes";
import type { StoredProcessDefinition } from "../../src/core/processes/domain";
import { employeeRecordType } from "../../src/modules/employees";
import { calendarDate } from "./calendarDate";
import { processService, transactWithProcesses } from "./processService";
import { taskService } from "./services";
import { signedIn } from "./signedIn";
import { ADMIN, SYSTEM } from "./testSecurityContext";

type StoredStep = StoredProcessDefinition["steps"][number];
type StoredTask = Extract<StoredStep, { kind: "task" }>["task"];

/** The employee date admins add in Settings for the offboarding journey. */
export const LAST_WORKING_DAY = "last_working_day";

/** Processes written through the builder and run by the people in them, on a day the test moves. */
export function authoredProcesses(
  orm: Orm,
  firstDay: string,
  module: Pick<
    Parameters<typeof transactWithProcesses>[1],
    "recordTypes" | "triggeringEvents"
  > = {},
) {
  let day = calendarDate(firstDay);
  const today = () => day;
  const employee = employeeRecordType(orm);
  const { triggeringEvents } = module;
  const recordTypes = {
    ...module.recordTypes,
    employee: {
      ...employee,
      processes: { ...employee.processes!, dateFields: ["startDate", LAST_WORKING_DAY] },
    },
  };
  const reminded: { taskId: string }[] = [];
  const transact = transactWithProcesses(orm, { today, recordTypes, triggeringEvents });
  const processes = processService(orm, {
    today,
    transact,
    recordTypes,
    triggeringEvents,
    notifyOverdueAssignee: (_tx, task) => {
      reminded.push({ taskId: task.taskId });
      return Promise.resolve();
    },
  });
  const tasks = taskService(orm, {
    transact,
    decideApproval: (ctx, tx, input) => processes.decideApproval(ctx, tx, input),
  });
  const read = (runId: string) => processes.readRun(ADMIN, runId);

  return {
    processes,
    transact,
    reminded,
    read,
    /** Writes, publishes and turns on a process, as an admin does. */
    async publish(name: string, definition: StoredProcessDefinition): Promise<string> {
      const { key } = await processes.builder.createProcess(ADMIN, name);
      await processes.builder.saveDraft(ADMIN, {
        processKey: key,
        name,
        description: "",
        definition,
      });
      await processes.builder.publishDraft(ADMIN, key);
      await processes.turnOn(ADMIN, key);
      return key;
    },
    /** Broccoli's daily pass on a later day. */
    async dayComes(date: string) {
      day = calendarDate(date);
      return processes.startDueRuns(SYSTEM, day);
    },
    /** The step's assignee finishes its task, with a result when it asks for one. */
    async finish(runId: string, stepKey: string, code?: string, comment?: string) {
      const { steps } = await read(runId);
      const task = steps.find(({ key }) => key === stepKey)?.task;
      if (!task) throw new Error(`Step ${stepKey} has no task.`);
      await tasks.markDone(
        signedIn(orm, { employeeId: task.assigneeEmployeeId, profiles: ["EMPLOYEE"] }),
        task.id,
        code ? { result: { code, comment } } : undefined,
      );
      return read(runId);
    },
    async setLastWorkingDay(employeeId: string, date: string) {
      await ormOf(orm).execute(
        sql`update employees set fields = jsonb_build_object(${LAST_WORKING_DAY}::text, ${date}::text) where id = ${employeeId}`,
      );
    },
  };
}

/** One step that gives a task to the subject's manager, unless told otherwise. */
export function authoredStep(
  key: string,
  { step = {}, ...task }: Partial<StoredTask> & { step?: Partial<StoredStep> } = {},
): StoredStep {
  return {
    after: [],
    ...step,
    key,
    kind: "task",
    task: {
      assignee: { kind: "subjects_manager" },
      title: key,
      description: null,
      due: { amount: 0, unit: "calendar_days" },
      resultForm: null,
      ...task,
    },
  };
}

/** A result form of these codes; the ones ending in "!" need an explanation. */
export function choiceOf(...codes: string[]) {
  return {
    kind: "choice" as const,
    display: "buttons" as const,
    options: codes.map((given) => {
      const code = given.replace("!", "");
      return { code, label: code, commentRequired: given.endsWith("!") };
    }),
  };
}

/** A process about an employee without an outcome, unless told otherwise. */
export function authoredDefinition(
  given: Pick<StoredProcessDefinition, "trigger" | "steps"> & Partial<StoredProcessDefinition>,
): StoredProcessDefinition {
  return { subject: { recordType: "employee" }, outcome: null, ...given };
}

/** Each step's key with its status, and its task's due date while the task is open. */
export function standingOf({ steps }: ProcessRunDetails): Record<string, CalendarDate | string> {
  return Object.fromEntries(
    steps.map(({ key, status, task }) => [
      key,
      status === "step_awaiting_task_completion" ? (task?.dueDate ?? "open") : status,
    ]),
  );
}
