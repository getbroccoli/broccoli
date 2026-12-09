import { ApplicationError } from "@getbroccoli/sdk";
import { dateInLondon } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import { PrincipalSecurityContext, type SecurityContext } from "@getbroccoli/sdk/security";

import type { TaskService } from "../../tasks";
import { type AssigneeRule, type CheckedPageStep, fieldsOfRule, resolveAssignee } from "../domain";
import type { PeoplePort } from "../ports";
import { readAssigneeCandidates } from "./readAssigneeCandidates";

/** A module process's task: one page visit for its assignee, done once they give it a result. */
export const PROCESS_PAGE_TO_DO = "process_page_to_do";

export interface PageTaskDependencies {
  tasks: TaskService;
  people: PeoplePort;
  recordTypes: () => RecordTypeRegistry;
  now: () => Date;
}

/** The run as its page tasks read it: its record and the employee it is about. */
export interface PageTaskRun {
  id: string;
  recordType: string;
  recordId: string;
  subjectEmployeeId: string | null;
}

/** The employee the page step's assignee rule names for the run today; null for nobody. */
export async function pageAssignee(
  { people, recordTypes, now }: PageTaskDependencies,
  tx: Tx,
  rule: AssigneeRule,
  run: PageTaskRun,
): Promise<string | null> {
  const subjectId = run.subjectEmployeeId;
  const subject = subjectId
    ? ((await people.readPeople(tx, [subjectId])).get(subjectId) ?? null)
    : null;
  const capabilities = recordTypes()[run.recordType as RecordType]?.processes;
  const [candidates] = await readAssigneeCandidates(
    { people, recordTypes: capabilities ? { [run.recordType]: capabilities } : {} },
    tx,
    [
      {
        subject,
        day: dateInLondon(now()),
        employeeFields: fieldsOfRule(rule),
        record: { recordType: run.recordType, recordId: run.recordId },
      },
    ],
  );
  return resolveAssignee(rule, candidates!)?.employeeId ?? null;
}

/** Creates as Broccoli the task giving the step's page to the employee, about the run's record; returns its id. */
export async function createPageTask(
  { tasks }: PageTaskDependencies,
  tx: Tx,
  {
    run,
    processKey,
    step,
    assigneeEmployeeId,
  }: {
    run: PageTaskRun;
    processKey: string;
    step: CheckedPageStep;
    assigneeEmployeeId: string;
  },
): Promise<string> {
  const [task] = await tasks.createTasks(PrincipalSecurityContext.system(), tx, [
    {
      type: PROCESS_PAGE_TO_DO,
      sourceKey: processKey,
      title: step.page.title,
      assigneeEmployeeId,
      subjectEmployeeId: run.subjectEmployeeId,
      // A run with no record is about the user who started it, which no task links to.
      record:
        run.recordType === "user" ? null : { recordType: run.recordType, recordId: run.recordId },
      cause: { kind: "PROCESS_RUN", ref: run.id },
    },
  ]);
  return task!.id;
}

/** The page task the caller holds; null for one they do not, or that gives no page. */
export async function readOwnTask(tasks: TaskService, ctx: SecurityContext, taskId: string) {
  try {
    const task = await tasks.readTask(ctx, taskId);
    return task.assigneeEmployeeId === ctx.user?.employeeId && task.type === PROCESS_PAGE_TO_DO
      ? task
      : null;
  } catch (error) {
    if (error instanceof ApplicationError && error.code === "NOT_FOUND") return null;
    throw error;
  }
}
