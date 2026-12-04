import { satisfies } from "semver";
import type { ManualProcessDeclaration, PageDeclaration } from "@broccoli/sdk/processes";
import type { RecordPort, RecordTypeRegistry } from "@broccoli/sdk/records";
import {
  PAGE_CATALOG_VERSION,
  type PageSpec,
  parsePageSpec,
  type RecordListProps,
} from "@broccoli/web-sdk/pages";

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
      const reason = processProblem(process, pageIds, portOf);
      if (reason) throw refuse(`process ${process.key} ${reason}`);
    }
    const specs = new Map<string, PageSpec>();
    for (const page of module.pages ?? []) {
      const parsed = parsePage(page, portOf);
      if (typeof parsed === "string") throw refuse(`page ${page.id} ${parsed}`);
      specs.set(page.id, parsed);
    }
    return (module.processes ?? []).map((process) => checked(module, process, specs));
  });
}

/** Reads a record type's port, if the declaring module reaches it. */
type PortOf = (recordType: string) => RecordPort | undefined;

const UNREACHED = "which offers no record port the module reaches";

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
    subjectRecordType: subject?.recordType ?? null,
    firstStep: { key: first!.key, page: { title: page.title, spec: specs.get(page.id)! } },
  };
}

/** The page's spec as parsed, or why it was refused. */
function parsePage({ catalog, spec }: PageDeclaration, portOf: PortOf): PageSpec | string {
  if (!satisfies(PAGE_CATALOG_VERSION, catalog)) {
    return `needs page catalog ${catalog}, but this build has ${PAGE_CATALOG_VERSION}`;
  }
  const parsed = parsePageSpec(spec);
  // The parser's problems end with a full stop, which the module's diagnostic adds again.
  if (!parsed.spec) return parsed.problem.replace(/\.$/, "");
  for (const [key, props] of recordLists(parsed.spec)) {
    const reason = recordListProblem(props, portOf);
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
  return null;
}
