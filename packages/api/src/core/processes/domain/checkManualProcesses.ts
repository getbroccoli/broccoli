import { satisfies } from "semver";
import { parseCalendarDate } from "@broccoli/sdk/dates";
import type {
  ManualLayout,
  ManualProcessDeclaration,
  PageDeclaration,
} from "@broccoli/sdk/processes";
import type { RecordPort, RecordTypeRegistry } from "@broccoli/sdk/records";
import {
  PAGE_CATALOG_VERSION,
  type PageSpec,
  parsePageSpec,
  portFilterOf,
  type RecordListFilter,
  type RecordListProps,
} from "@broccoli/web-sdk/pages";

import { parseRecordListArgs } from "../../records";
import { conditionWithToday, usesToday } from "./withToday";

/** A module as the check reads it: its id, the modules it depends on, its record types, processes and pages. */
export interface ManualProcessModule {
  id: string;
  dependsOn: readonly string[];
  recordTypes?: RecordTypeRegistry;
  processes?: readonly ManualProcessDeclaration[];
  pages?: readonly PageDeclaration[];
}

/** A manual process as checked at startup, with the page its first step shows parsed. */
export interface CheckedManualProcess {
  moduleId: string;
  key: string;
  menu: { label: string; position: number } | null;
  layout: ManualLayout;
  /** The record type a link may name as its subject; null when a link may name none. */
  subjectRecordType: string | null;
  firstStep: { key: string; page: { title: string; spec: PageSpec } };
}

/**
 * Refuses, naming the module and its process, page or element, a manual process or page that could
 * not open: a page it does not declare, a spec the catalog refuses, or records it cannot reach.
 * Returns the processes with their first pages parsed.
 */
export function checkManualProcesses(
  modules: readonly ManualProcessModule[],
): CheckedManualProcess[] {
  const ports = portsByType(modules);
  const canonicalId = canonicalIdOf(modules);
  return modules.flatMap((module) => {
    const refuse = (reason: string) => new Error(`Module ${module.id}: ${reason}.`);
    const portOf = (recordType: string) => {
      const owned = ports.get(recordType);
      const reached =
        owned && (owned.moduleId === module.id || module.dependsOn.includes(owned.moduleId));
      return reached ? owned.port : undefined;
    };
    const pageIds = uniqueKeys(module.pages ?? [], ({ id }) => id, "two pages have the id", refuse);
    uniqueKeys(module.processes ?? [], ({ key }) => key, "two processes are keyed", refuse);
    for (const process of module.processes ?? []) {
      if (!PROCESS_KEY.test(process.key)) {
        throw refuse(
          `process key ${process.key} is not lowercase letters, digits and hyphens starting with a letter`,
        );
      }
      const reason = processProblem(process, pageIds, portOf);
      if (reason) throw refuse(`process ${process.key} ${reason}`);
    }
    const specs = new Map<string, PageSpec>();
    for (const page of module.pages ?? []) {
      const parsed = parsePage(page, portOf, canonicalId);
      if (typeof parsed === "string") throw refuse(`page ${page.id} ${parsed}`);
      specs.set(page.id, parsed);
    }
    return (module.processes ?? []).map((process) => checked(module, process, specs));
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

function portsByType(modules: readonly ManualProcessModule[]) {
  const ports = new Map<string, { moduleId: string; port: RecordPort }>();
  for (const { id, recordTypes = {} } of modules) {
    for (const [recordType, registration] of Object.entries(recordTypes)) {
      if (registration?.port) ports.set(recordType, { moduleId: id, port: registration.port });
    }
  }
  return ports;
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

function processProblem(
  { trigger, subject, steps }: ManualProcessDeclaration,
  pageIds: ReadonlySet<string>,
  portOf: PortOf,
): string | null {
  if (!trigger.visibility.includes("in_app")) return "must be visible in_app";
  if (trigger.layout !== undefined && !Object.hasOwn(LAYOUTS, trigger.layout)) {
    return `has layout ${trigger.layout}, which is not ${Object.keys(LAYOUTS).join(" or ")}`;
  }
  const position = trigger.menu?.position;
  if (position !== undefined && !isMenuPosition(position)) {
    return `has menu position ${position}, which is not a whole number from ${MIN_POSITION} to ${MAX_POSITION}`;
  }
  if (steps.length === 0) return "has no steps";
  const unknownPage = steps.find(({ page }) => !pageIds.has(page));
  if (unknownPage) {
    return `step ${unknownPage.key} shows page ${unknownPage.page}, which the module does not declare`;
  }
  if (subject && !portOf(subject.recordType)) {
    return `names subject record type ${subject.recordType}, ${UNREACHED}`;
  }
  return null;
}

function checked(
  module: ManualProcessModule,
  { key, trigger, subject, steps }: ManualProcessDeclaration,
  specs: ReadonlyMap<string, PageSpec>,
): CheckedManualProcess {
  const [first] = steps;
  const page = module.pages!.find(({ id }) => id === first!.page)!;
  return {
    moduleId: module.id,
    key,
    menu: trigger.menu ?? null,
    layout: trigger.layout ?? "with_navigation",
    subjectRecordType: subject?.recordType ?? null,
    firstStep: { key: first!.key, page: { title: page.title, spec: specs.get(page.id)! } },
  };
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
  for (const [key, props] of recordLists(parsed.spec)) {
    const reason = recordListProblem(props, portOf, canonicalId);
    if (reason) return `element ${key} ${reason}`;
  }
  return parsed.spec;
}

function recordLists(spec: PageSpec): [string, RecordListProps][] {
  return Object.entries(spec.elements).flatMap(([key, element]) =>
    element.type === "RecordList" ? [[key, element.props] as [string, RecordListProps]] : [],
  );
}

function recordListProblem(
  { recordType, columns, filter = [] }: RecordListProps,
  portOf: PortOf,
  canonicalId: CanonicalId,
): string | null {
  const port = portOf(recordType);
  if (!port) return `names record type ${recordType}, ${UNREACHED}`;
  const fields = new Map(port.fields.map((field) => [field.name, field]));
  const unknown = columns.find((column) => !fields.has(column));
  if (unknown) return `shows field ${unknown}, which ${recordType} does not describe`;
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
