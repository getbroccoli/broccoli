import type {
  EventProcessTrigger,
  ManualLayout,
  ManualVisibility,
  PageDeclaration,
  ProcessActionRegistration,
  ProcessDeclaration,
} from "@getbroccoli/sdk/processes";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";
import type { PageSpec } from "@getbroccoli/web-sdk/pages";

import {
  type CheckedPageStep,
  type CheckedStep,
  checkedSteps,
  stepGraphProblem,
} from "./pageSteps";
import { actionProblem } from "./actionParams";
import type { TriggeringEvents } from "./eventTrigger";
import { assigneeProblem, triggerProblem } from "./processTriggerChecks";
import {
  type AttachmentsOn,
  type CanonicalId,
  canonicalIdOf,
  checkPageSpec,
  type PortOf,
  reachedRegistrations,
  type TakesCustomFields,
  UNREACHED,
} from "./checkPageSpec";
import { type PublicLink, publicLinkOf, publicPagesProblem } from "./publicProcesses";
import { checkEach, collectProblems, moduleProblem } from "../../../utils";

export type { CheckedActionStep, CheckedPageStep, CheckedStep } from "./pageSteps";

/** A module as the check reads it: its id, the modules it depends on, its record types, processes and pages. */
export interface ManualProcessModule {
  id: string;
  dependsOn: readonly string[];
  recordTypes?: Record<string, RecordTypeRegistration>;
  processes?: readonly ProcessDeclaration[];
  pages?: readonly PageDeclaration[];
}

/** A module's process as checked at startup, with its steps' pages parsed. */
export interface CheckedManualProcess extends PublicLink {
  moduleId: string;
  key: string;
  /** The event that starts it, for a process started on an event; null for one a person starts. */
  eventTrigger: EventProcessTrigger | null;
  menu: { label: string; position: number } | null;
  layout: ManualLayout;
  /** The record type a link may name as its subject; null when a link may name none. */
  subjectRecordType: string | null;
  /** Where people start it; none for a process started on an event. */
  visibility: readonly ManualVisibility[];
  /** The first, a page step, shows when the process opens. */
  steps: CheckedStep[];
  /** The declaration as the module wrote it, which a run stores as its definition. */
  declaration: ProcessDeclaration;
}

/** The actions modules registered, by name, which action steps may run. */
export type RegisteredActions = Readonly<Record<string, ProcessActionRegistration<unknown>>>;

/**
 * Refuses, naming the module and its process, page or element, a process or page that could not
 * open or move between its pages: a page it does not declare, a step graph a run cannot follow, a
 * spec the catalog refuses, a result or value its pages cannot give, records it cannot reach, an
 * event that cannot start it, or a page step it cannot give anyone. Returns the processes with
 * their steps checked.
 */
export function checkManualProcesses(
  modules: readonly ManualProcessModule[],
  actions: RegisteredActions = {},
  triggeringEvents: TriggeringEvents = {},
): CheckedManualProcess[] {
  const reachedBy = reachedRegistrations(modules);
  const canonicalId = canonicalIdOf(modules);
  return checkEach(modules, (module) => {
    const refuse = (reason: string) => moduleProblem(module.id, reason);
    const reachedOf = reachedBy(module);
    const portOf = (recordType: string) => reachedOf(recordType)?.port;
    const attachmentsOn = (recordType: string) => reachedOf(recordType)?.attachments === true;
    const takesCustomFields = (recordType: string) =>
      reachedOf(recordType)?.customFields !== undefined;
    const employeeFieldsOf = (recordType: string) =>
      reachedOf(recordType)?.processes?.employeeFields ?? [];
    const problems = collectProblems();
    const pageIds = problems.need(() =>
      uniqueKeys(module.pages ?? [], ({ id }) => id, "two pages have the id", refuse),
    );
    problems.check(() =>
      uniqueKeys(module.processes ?? [], ({ key }) => key, "two processes are keyed", refuse),
    );
    const reach = {
      pageIds,
      portOf,
      employeeFieldsOf,
      // A type without processes has no readEmployees, so a custom assignee field would pass
      // startup and fail at run time; only a type that processes reach may name one.
      takesCustomFields: (recordType: string) =>
        takesCustomFields(recordType) && reachedOf(recordType)?.processes !== undefined,
      actions,
      triggeringEvents,
    };
    problems.check(() =>
      checkEach(module.processes ?? [], (process) => {
        const reason = declarationProblem(process, reach);
        if (reason) throw refuse(reason);
      }),
    );
    const pages = new Map<string, CheckedPageStep["page"]>();
    problems.check(() =>
      checkEach(module.pages ?? [], (page) => {
        const spec = parsePage(page, portOf, canonicalId, attachmentsOn, takesCustomFields);
        if (typeof spec === "string") throw refuse(`page ${page.id} ${spec}`);
        pages.set(page.id, { title: page.title, spec });
      }),
    );
    // The steps read the pages, so they are checked once every declaration passed.
    problems.throwIfAny();
    return checkEach(module.processes ?? [], (declaration) =>
      checkedProcessOf(module.id, declaration, pages, portOf, refuse),
    );
  }).flat();
}

/** Why the module's process cannot run: its key, trigger, steps or subject; null when it can. */
function declarationProblem(process: ProcessDeclaration, reach: ProcessReach): string | null {
  if (!PROCESS_KEY.test(process.key)) {
    return `process key ${process.key} is not lowercase letters, digits and hyphens starting with a letter`;
  }
  const reason = processProblem(process, reach);
  return reason && `process ${process.key} ${reason}`;
}

/** The process with its steps checked against the module's pages; refuses steps a run cannot follow. */
function checkedProcessOf(
  moduleId: string,
  declaration: ProcessDeclaration,
  pages: ReadonlyMap<string, CheckedPageStep["page"]>,
  portOf: PortOf,
  refuse: (reason: string) => Error,
): CheckedManualProcess {
  const { key, trigger, subject } = declaration;
  const steps = checkedSteps(declaration.steps, pages, portOf);
  if (typeof steps === "string") throw refuse(`process ${key} ${steps}`);
  const publicProblem = publicPagesProblem(declaration, pages);
  if (publicProblem) throw refuse(`process ${key} ${publicProblem}`);
  const manual = trigger.kind === "manual";
  return {
    moduleId,
    key,
    eventTrigger: manual ? null : trigger,
    menu: (manual && trigger.menu) || null,
    layout: trigger.layout ?? "with_navigation",
    subjectRecordType: subject?.recordType ?? null,
    visibility: manual ? trigger.visibility : [],
    ...publicLinkOf(manual ? trigger : {}),
    steps,
    declaration,
  };
}

/** What a process key may hold: it is a segment of the process's address. */
const PROCESS_KEY = /^[a-z][a-z0-9-]*$/;

function uniqueKeys<Item>(
  items: readonly Item[],
  keyOf: (item: Item) => string,
  duplicate: string,
  refuse: (reason: string) => Error,
): Set<string> {
  const keys = new Set<string>();
  for (const item of items) {
    const key = keyOf(item);
    if (keys.has(key)) throw refuse(`${duplicate} ${key}`);
    keys.add(key);
  }
  return keys;
}

/** What a module's processes may name: its pages, the record types and actions it reaches, the events that start processes. */
interface ProcessReach {
  pageIds: ReadonlySet<string>;
  portOf: PortOf;
  /** The employee fields a record type lists for processes, which a `record_employee` assignee may name. */
  employeeFieldsOf: (recordType: string) => readonly string[];
  /** Whether a record type takes custom fields an assignee may name, which the load check covers. */
  takesCustomFields: (recordType: string) => boolean;
  actions: RegisteredActions;
  triggeringEvents: TriggeringEvents;
}

function processProblem(process: ProcessDeclaration, reach: ProcessReach): string | null {
  const { trigger, subject, steps } = process;
  const problem = triggerProblem(process, reach.triggeringEvents);
  if (problem) return problem;
  if (steps.length === 0) return "has no steps";
  const graphProblem = stepGraphProblem(steps, trigger.kind);
  if (graphProblem) return graphProblem;
  for (const step of steps) {
    if (step.kind === "page" && !reach.pageIds.has(step.page)) {
      return `step ${step.key} shows page ${step.page}, which the module does not declare`;
    }
    const reason =
      step.kind === "action"
        ? actionProblem(step, steps, reach.actions)
        : assigneeProblem(step.assignee, trigger.kind, subject, reach);
    if (reason) return `step ${step.key} ${reason}`;
  }
  if (subject && !reach.portOf(subject.recordType)) {
    return `names subject record type ${subject.recordType}, ${UNREACHED}`;
  }
  return null;
}

/** The page's spec as parsed, or why it was refused: as any page's, and its heading its declared title. */
function parsePage(
  page: PageDeclaration,
  portOf: PortOf,
  canonicalId: CanonicalId,
  attachmentsOn: AttachmentsOn,
  takesCustomFields: TakesCustomFields,
): PageSpec | string {
  const spec = checkPageSpec(
    page,
    "process",
    portOf,
    canonicalId,
    attachmentsOn,
    takesCustomFields,
  );
  if (typeof spec === "string") return spec;
  // The declaration's title names the page in the app; its heading may not say otherwise.
  for (const [key, element] of Object.entries(spec.elements)) {
    if (element.type !== "Page" || element.props.title === page.title) continue;
    const { title } = element.props;
    const shown = typeof title === "string" ? title : JSON.stringify(title);
    return `element ${key} has title ${shown}, which differs from the page's title ${page.title}`;
  }
  return spec;
}
