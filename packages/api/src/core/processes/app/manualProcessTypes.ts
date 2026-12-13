import type { Logger } from "@getbroccoli/sdk";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { ManualLayout, ManualTrigger } from "@getbroccoli/sdk/processes";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { PageSpec } from "@getbroccoli/web-sdk/pages";

import type { Task, TaskService } from "../../tasks";
import type { CheckedManualProcess, RegisteredActions, TriggeringEvents } from "../domain";
import type { PeoplePort } from "../ports";

// The shapes the manual process service takes and returns.

/** A stored run of a manual process with its visits in order. */
export interface ManualProcessRun {
  id: string;
  process: ManualProcess;
  status: "in_progress" | "finished" | "cancelled";
  visits: ManualProcessRunVisit[];
}

/** A visit of a stored run: a page's with its result and values, or an action step's. */
export interface ManualProcessRunVisit {
  visit: number;
  stepKey: string;
  result: string | null;
  values: Record<string, string | null>;
}

/** A manual process as the app menu and its link see it. */
export interface ManualProcess {
  /** `<moduleId>/<key>`. */
  id: string;
  moduleId: string;
  key: string;
  menu: NonNullable<ManualTrigger["menu"]> | null;
  layout: ManualLayout;
}

/** Which process to open, and the record it is about, if any. */
export interface ScreenRunStart {
  moduleId: string;
  processKey: string;
  recordId: string | null;
}

/** An open screen run and the page its open visit shows, with the state the page starts with. */
export interface OpenedScreenRun {
  id: string;
  process: ManualProcess;
  page: { visit: number; stepKey: string; title: string; specJson: PageSpec; stateJson: unknown };
}

/** A result for a screen run's visit, with the page's state when it was given. */
export interface ScreenRunResult {
  screenRunId: string;
  visit: number;
  result: string;
  state: unknown;
}

/**
 * Where a result took the run: the next page, or the end of the screen run, with the task its next
 * page became when that task is the person's own.
 */
export type ScreenRunMove =
  | { screenRun: OpenedScreenRun; endedScreenRunId: null; nextTaskId: null }
  | { screenRun: null; endedScreenRunId: string; nextTaskId: string | null };

/** The run to resume, with the process its address names. */
export interface ScreenRunToResume {
  id: string;
  moduleId: string;
  processKey: string;
}

/** A run resumed: its page, or waiting for a task, or the id of a run that ended. */
export interface ScreenRunResume {
  screenRun: OpenedScreenRun | null;
  waiting: boolean;
  nextTaskId: string | null;
  endedScreenRunId: string | null;
}

/** The page a task gives its assignee. */
export interface TaskPage {
  task: Task;
  process: ManualProcess;
  page: OpenedScreenRun["page"];
}

/** A result for a task's page visit, with the page's state when it was given. */
export interface TaskPageResult {
  taskId: string;
  visit: number;
  result: string;
  state: unknown;
}

/** The task answered, and the task the next page became when it is the person's own. */
export interface TaskPageMove {
  taskId: string;
  nextTaskId: string | null;
}

export interface ManualProcessServiceDependencies {
  orm: Orm;
  transact: Transact;
  /** The manual processes of the build's modules, as startup checked them. */
  processes: readonly CheckedManualProcess[];
  /** The actions modules registered, which action steps run. */
  actions: RegisteredActions;
  /** Held while a stored run that names employees changes, as deleting one takes it first. */
  employees: Employees;
  /** Every registered record type, read on each start: a subject is read through its record port. */
  recordTypes: () => RecordTypeRegistry;
  /** Gives pages to people as tasks. */
  tasks: TaskService;
  /** Who a page step's assignee rule names. */
  people: PeoplePort;
  /** The events that may start a process, by type. */
  triggeringEvents: TriggeringEvents;
  logger: Logger;
  /** The clock: when a screen run goes idle, and today in London for its pages. */
  now?: () => Date;
  newId?: () => string;
}
