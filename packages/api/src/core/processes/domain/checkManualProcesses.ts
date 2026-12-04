import { satisfies } from "semver";
import { parseCalendarDate } from "@broccoli/sdk/dates";
import type {
  AssigneeRule,
  EventProcessDeclaration,
  EventProcessTrigger,
  ManualLayout,
  ManualTrigger,
  PageDeclaration,
  ProcessActionRegistration,
  ProcessDeclaration,
} from "@broccoli/sdk/processes";
import type { RecordPort, RecordTypeRegistration, RecordTypeRegistry } from "@broccoli/sdk/records";
import {
  PAGE_CATALOG_VERSION,
  type PageElement,
  type PageSpec,
  parsePageSpec,
  portFilterOf,
  type RecordListFilter,
  type RecordListProps,
} from "@broccoli/web-sdk/pages";

import { parseRecordListArgs } from "../../records";
import {
  type CheckedPageStep,
  type CheckedStep,
  checkedSteps,
  stepGraphProblem,
} from "./pageSteps";
import { actionProblem } from "./actionParams";
import { fieldsOfRule } from "./assigneeRule";
import { assigneeRuleSchema } from "./definitionSchema";
import type { TriggeringEvents } from "./eventTrigger";
import { conditionWithToday, usesToday } from "./withToday";

export type { CheckedActionStep, CheckedPageStep, CheckedStep } from "./pageSteps";

/** A module as the check reads it: its id, the modules it depends on, its record types, processes and pages. */
export interface ManualProcessModule {
  id: string;
  dependsOn: readonly string[];
  recordTypes?: RecordTypeRegistry;
  processes?: readonly ProcessDeclaration[];
  pages?: readonly PageDeclaration[];
}

/** A module's process as checked at startup, with its steps' pages parsed. */
export interface CheckedManualProcess {
  moduleId: string;
  key: string;
  /** The event that starts it, for a process started on an event; null for one a person starts. */
  eventTrigger: EventProcessTrigger | null;
  menu: { label: string; position: number } | null;
  layout: ManualLayout;
  /** The record type a link may name as its subject; null when a link may name none. */
  subjectRecordType: string | null;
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
  const registrations = registrationsByType(modules);
  const canonicalId = canonicalIdOf(modules);
  return modules.flatMap((module) => {
    const refuse = (reason: string) => new Error(`Module ${module.id}: ${reason}.`);
    const reachedOf = (recordType: string) => {
      const owned = registrations.get(recordType);
      const reached =
        owned && (owned.moduleId === module.id || module.dependsOn.includes(owned.moduleId));
      return reached ? owned.registration : undefined;
    };
    const portOf = (recordType: string) => reachedOf(recordType)?.port;
    const employeeFieldsOf = (recordType: string) =>
      reachedOf(recordType)?.processes?.employeeFields ?? [];
    const pageIds = uniqueKeys(module.pages ?? [], ({ id }) => id, "two pages have the id", refuse);
    uniqueKeys(module.processes ?? [], ({ key }) => key, "two processes are keyed", refuse);
    for (const process of module.processes ?? []) {
      if (!PROCESS_KEY.test(process.key)) {
        throw refuse(
          `process key ${process.key} is not lowercase letters, digits and hyphens starting with a letter`,
        );
      }
      const reason = processProblem(process, {
        pageIds,
        portOf,
        employeeFieldsOf,
        actions,
        triggeringEvents,
      });
      if (reason) throw refuse(`process ${process.key} ${reason}`);
    }
    const pages = new Map<string, CheckedPageStep["page"]>();
    for (const page of module.pages ?? []) {
      const spec = parsePage(page, portOf, canonicalId);
      if (typeof spec === "string") throw refuse(`page ${page.id} ${spec}`);
      pages.set(page.id, { title: page.title, spec });
    }
    return (module.processes ?? []).map((declaration) => {
      const { key, trigger, subject, steps } = declaration;
      const checked = checkedSteps(steps, pages);
      if (typeof checked === "string") throw refuse(`process ${key} ${checked}`);
      const manual = trigger.kind === "manual";
      return {
        moduleId: module.id,
        key,
        eventTrigger: manual ? null : trigger,
        menu: (manual && trigger.menu) || null,
        layout: trigger.layout ?? "with_navigation",
        subjectRecordType: subject?.recordType ?? null,
        steps: checked,
        declaration,
      };
    });
  });
}

/** Reads a record type's port, if the declaring module reaches it. */
type PortOf = (recordType: string) => RecordPort | undefined;

/** A record id in its type's stored form, as a link filter's value; null when the type refuses it. */
type CanonicalId = (recordType: string, id: string) => string | null;

const UNREACHED = "which has no record port in the module or a module it depends on";

/** What a process key may hold: it is a segment of the process's address. */
const PROCESS_KEY = /^[a-z][a-z0-9-]*$/;

/** Every layout, so a new one in the SDK fails to compile until startup accepts it. */
const LAYOUTS = { with_navigation: true, full_screen: true } satisfies Record<ManualLayout, true>;

/** The menu position range GraphQL's `Int` carries. */
const MIN_POSITION = -(2 ** 31);
const MAX_POSITION = 2 ** 31 - 1;

/** Any day stands in for `$today`, which each run fills; startup checks only that a date fits. */
const SAMPLE_TODAY = parseCalendarDate("2000-01-01")!;

/** The record types modules register, by type, with the module registering each. */
function registrationsByType(modules: readonly ManualProcessModule[]) {
  const registrations = new Map<
    string,
    { moduleId: string; registration: RecordTypeRegistration }
  >();
  for (const { id, recordTypes = {} } of modules) {
    for (const [recordType, registration] of Object.entries(recordTypes)) {
      if (registration) registrations.set(recordType, { moduleId: id, registration });
    }
  }
  return registrations;
}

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
  actions: RegisteredActions;
  triggeringEvents: TriggeringEvents;
}

function processProblem(process: ProcessDeclaration, reach: ProcessReach): string | null {
  const { trigger, subject, steps } = process;
  const triggerProblem = isEventProcess(process)
    ? eventTriggerProblem(process.trigger, process.subject, reach.triggeringEvents)
    : manualTriggerProblem(process.trigger);
  if (triggerProblem) return triggerProblem;
  if (steps.length === 0) return "has no steps";
  const graphProblem = stepGraphProblem(steps);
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

function isEventProcess(process: ProcessDeclaration): process is EventProcessDeclaration {
  return process.trigger.kind === "on_event";
}

function manualTriggerProblem(trigger: ManualTrigger): string | null {
  if (!trigger.visibility.includes("in_app")) return "must be visible in_app";
  if (trigger.layout !== undefined && !Object.hasOwn(LAYOUTS, trigger.layout)) {
    return `has layout ${trigger.layout}, which is not ${Object.keys(LAYOUTS).join(" or ")}`;
  }
  // Its menu label is the stored process's name, which a run's first save needs.
  if (trigger.menu && trigger.menu.label.trim() === "") return "has a blank menu label";
  const position = trigger.menu?.position;
  if (position !== undefined && !isMenuPosition(position)) {
    return `has menu position ${position}, which is not a whole number from ${MIN_POSITION} to ${MAX_POSITION}`;
  }
  return null;
}

/** Why the event cannot start a run about the subject: not a triggering event, or about another record type. */
function eventTriggerProblem(
  trigger: EventProcessTrigger,
  subject: { recordType: string },
  triggeringEvents: TriggeringEvents,
): string | null {
  if (!Object.hasOwn(triggeringEvents, trigger.event)) {
    return `starts on event ${trigger.event}, which cannot trigger a process`;
  }
  const { recordType } = triggeringEvents[trigger.event]!;
  if (recordType !== subject.recordType) {
    return `names subject record type ${subject.recordType}, but event ${trigger.event} is about ${recordType}`;
  }
  if (trigger.layout !== undefined && !Object.hasOwn(LAYOUTS, trigger.layout)) {
    return `has layout ${trigger.layout}, which is not ${Object.keys(LAYOUTS).join(" or ")}`;
  }
  return null;
}

/**
 * Why a page step's assignee cannot name anyone: none on a process started on an event, which
 * nobody runs, or a record's employee field its subject's record type does not list.
 */
function assigneeProblem(
  assignee: AssigneeRule | undefined,
  triggerKind: ProcessDeclaration["trigger"]["kind"],
  subject: { recordType: string } | undefined,
  { employeeFieldsOf }: ProcessReach,
): string | null {
  if (!assignee) {
    return triggerKind === "on_event"
      ? "needs an assignee, as a process started on an event has nobody running it"
      : null;
  }
  if (!assigneeRuleSchema.safeParse(assignee).success) {
    return "has an assignee rule the engine does not know";
  }
  const fields = fieldsOfRule(assignee);
  if (fields.length === 0) return null;
  if (!subject) return "assigns to a record's field, but the process names no subject record type";
  const listed = employeeFieldsOf(subject.recordType);
  const unlisted = fields.find((field) => !listed.includes(field));
  return unlisted === undefined
    ? null
    : `assigns to field ${unlisted}, which ${subject.recordType} does not list as an employee field`;
}

/** The page's spec as parsed, or why it was refused. */
function parsePage(
  { title, catalog, spec }: PageDeclaration,
  portOf: PortOf,
  canonicalId: CanonicalId,
): PageSpec | string {
  if (!satisfies(PAGE_CATALOG_VERSION, catalog)) {
    return `needs page catalog ${catalog}, but this build has ${PAGE_CATALOG_VERSION}`;
  }
  const parsed = parsePageSpec(spec);
  // The parser's problems end with a full stop, which the module's diagnostic adds again.
  if (!parsed.spec) return parsed.problem.replace(/\.$/, "");
  // The declaration's title names the page in the app; its heading may not say otherwise.
  for (const [key, element] of Object.entries(parsed.spec.elements)) {
    if (element.type === "Page" && element.props.title !== title) {
      return `element ${key} has title ${element.props.title}, which differs from the page's title ${title}`;
    }
  }
  for (const [key, element] of Object.entries(parsed.spec.elements)) {
    const reason = recordReadProblem(element, portOf, canonicalId);
    if (reason) return `element ${key} ${reason}`;
  }
  return parsed.spec;
}

/** Why an element reading records cannot read them through a port the module reaches; null when none. */
function recordReadProblem(
  element: PageElement,
  portOf: PortOf,
  canonicalId: CanonicalId,
): string | null {
  switch (element.type) {
    case "RecordList":
      return recordListProblem(element.props, portOf, canonicalId);
    case "RecordDetail":
      return recordFieldsProblem(element.props.recordType, element.props.fields, portOf);
    case "Field":
      return recordFieldsProblem(element.props.recordType, [element.props.field], portOf);
    case "RecordForm": {
      const { recordType, fields } = element.props;
      const problem = recordFieldsProblem(recordType, fields, portOf);
      if (problem) return problem;
      const described = portOf(recordType)!.fields;
      const other = fields.find(
        (name) => described.find((f) => f.name === name)!.kind !== "person",
      );
      return other ? `shows field ${other} in a form, which is not a person field` : null;
    }
    case "Button": {
      const recordType = element.props.requires?.recordType;
      return recordType && !portOf(recordType)
        ? `requires update of record type ${recordType}, ${UNREACHED}`
        : null;
    }
    case "Status": {
      const { recordType, field } = element.props;
      const problem = recordFieldsProblem(recordType, [field], portOf);
      const kind = portOf(recordType)?.fields.find(({ name }) => name === field)?.kind;
      return (
        problem ??
        (kind === "choice" ? null : `shows field ${field} as a status, which is not a choice`)
      );
    }
    default:
      return null;
  }
}

/** Why the fields cannot be read from the record type: no port the module reaches, or a field it does not describe. */
function recordFieldsProblem(
  recordType: string,
  fieldNames: readonly string[],
  portOf: PortOf,
): string | null {
  const port = portOf(recordType);
  if (!port) return `names record type ${recordType}, ${UNREACHED}`;
  const unknown = fieldNames.find((name) => !port.fields.some((field) => field.name === name));
  return unknown ? `shows field ${unknown}, which ${recordType} does not describe` : null;
}

function recordListProblem(
  { recordType, columns, filter = [] }: RecordListProps,
  portOf: PortOf,
  canonicalId: CanonicalId,
): string | null {
  const columnsProblem = recordFieldsProblem(recordType, columns, portOf);
  if (columnsProblem) return columnsProblem;
  const port = portOf(recordType)!;
  const fields = new Map(port.fields.map((field) => [field.name, field]));
  const unfiltered = filter.find(({ field }) => !fields.get(field)?.filterable);
  if (unfiltered) {
    return `filters on field ${unfiltered.field}, which ${recordType} does not mark filterable`;
  }
  const undated = filter.find(
    (condition) => usesToday(condition) && fields.get(condition.field)!.kind !== "date",
  );
  if (undated) return `uses $today on field ${undated.field}, which is not a date`;
  const refused = filter.find((condition) => !portTakes(port, condition, canonicalId));
  if (refused) {
    return `filters on field ${refused.field} with an operator or value its kind does not take`;
  }
  return null;
}

/** Whether the port's own list parsing takes the condition, as it will on each run. */
function portTakes(
  port: RecordPort,
  condition: RecordListFilter,
  canonicalId: CanonicalId,
): boolean {
  try {
    // `isMe` needs no one in particular.
    parseRecordListArgs(
      port.fields,
      { filter: [portFilterOf(conditionWithToday(condition, SAMPLE_TODAY))] },
      { employeeId: null, canonicalId },
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads ids as the modules' record types do. shortcut: a link to a core record type, which no
 * module declares, passes any id; check it when a page may filter on one.
 */
function canonicalIdOf(modules: readonly ManualProcessModule[]): CanonicalId {
  const registrations = new Map(
    modules.flatMap(({ recordTypes = {} }) => Object.entries(recordTypes)),
  );
  return (recordType, id) => {
    const registration = registrations.get(recordType);
    return registration ? registration.canonicalId(id) : id;
  };
}

function isMenuPosition(position: number): boolean {
  return Number.isInteger(position) && position >= MIN_POSITION && position <= MAX_POSITION;
}
