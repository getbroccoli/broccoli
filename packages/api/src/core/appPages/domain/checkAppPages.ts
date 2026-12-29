import { z } from "zod";
import type { AppPageDeclaration, PageActionRegistration } from "@getbroccoli/sdk/module";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";
import type { ModulePermissions } from "@getbroccoli/sdk/security";
import type { PageActionBinding, PageElement, PageSpec } from "@getbroccoli/web-sdk/pages";

import {
  checkPageSpec,
  menuProblem,
  type PageModule,
  pageRecordChecks,
  type PageRecordChecks,
  type PortOf,
  stateFieldProblem,
  UNREACHED,
} from "../../processes";
import { editableFieldsOf } from "../../records";
import {
  checkEach,
  collectProblems,
  isNamespacedBy,
  moduleProblem,
  parseAppPagePath,
  type PathSegment,
} from "../../../utils";
import { addressShapeOf, paramNamesOf } from "./appPagePath";
import { createRecordProblem } from "./createRecordProblem";
import { pagePatternProblem } from "./pagePatternProblem";
import { tabLinkProblem } from "./tabLinks";

/** A module as the check reads it: its record types, the app pages it declares and the page actions it registers. */
export interface AppPageModule extends PageModule {
  appPages?: readonly AppPageDeclaration[];
  pageActions?: Readonly<Record<string, PageActionRegistration<unknown>>>;
  permissions?: ModulePermissions;
}

/** A param that addresses a record: by its id, or by the value of `field`; with `many`, records by their ids. */
export interface RecordParam {
  recordType: string;
  field: string | null;
  many: boolean;
  /** What the record type is called, as a link to one of its records names it. */
  label: string;
}

/** Whether a record type's updates may change the field, if its module reaches the type; a custom field's save checks its rights itself. */
type Editable = (recordType: string, field: string) => boolean;
type AppPageMenu = NonNullable<AppPageDeclaration["menu"]>;
type AppPageOpensFirst = NonNullable<AppPageDeclaration["opensFirst"]>;

/** A module's app page as checked at startup, with its path and spec parsed. */
export interface CheckedAppPage {
  moduleId: string;
  path: string;
  segments: readonly PathSegment[];
  menu: Omit<AppPageMenu, "section"> | null;
  /** The params that address a record, by name; the other params are plain text. */
  recordParams: Readonly<Record<string, RecordParam>>;
  /** The page that opens in its place, and for whom; null for most. */
  opensFirst: AppPageOpensFirst | null;
  spec: PageSpec;
}

/**
 * Refuses, naming the module and its page or element, an app page that could not open: a path
 * Broccoli cannot route or another page already answers, a menu entry on a page with params, a
 * param that cannot find its record, a spec the catalog refuses, or a button opening a page or
 * calling an action its module lacks, or a tab or `opensFirst` opening a page it cannot. Returns the
 * pages checked.
 */
export function checkAppPages(modules: readonly AppPageModule[]): CheckedAppPage[] {
  const checksFor = pageRecordChecks(modules);
  const shapes = new Map<string, { moduleId: string; path: string }>();
  return checkEach(modules, (module) => {
    const refuse = (reason: string) => moduleProblem(module.id, reason);
    const checks = checksFor(module);
    const problems = collectProblems();
    // One more dot would let a module whose id extends this one's register the same name.
    problems.check(() =>
      checkEach(Object.entries(module.pageActions ?? {}), ([name, action]) => {
        if (!isNamespacedBy(module.id, name)) {
          throw refuse(`registers page action ${name}, which must be named ${module.id}.<name>`);
        }
        const reason = shownWhenProblem(action, checks.portOf);
        if (reason) throw refuse(`registers page action ${name} ${reason}`);
      }),
    );
    const pages =
      problems.check(() =>
        checkEach(module.appPages ?? [], (page) => {
          const checked = checkedPage(module.id, module.permissions, page, checks);
          if (typeof checked === "string") throw refuse(`page ${page.path} ${checked}`);
          const shape = addressShapeOf(checked.segments);
          const taken = shapes.get(shape);
          if (taken) {
            throw refuse(
              `page ${page.path} has the address of page ${taken.path} of module ${taken.moduleId}`,
            );
          }
          shapes.set(shape, { moduleId: module.id, path: page.path });
          return checked;
        }),
      ) ?? [];
    // A binding names the module's other pages, so it is checked once every page passed.
    problems.throwIfAny();
    checkBindings(module, pages, refuse);
    return pages;
  }).flat();
}

function checkBindings(
  { id, pageActions = {}, permissions }: AppPageModule,
  pages: readonly CheckedAppPage[],
  refuse: (reason: string) => Error,
): void {
  const paramsByPath = new Map(pages.map((page) => [page.path, paramNamesOf(page.segments)]));
  checkEach(pages, (page) => {
    const reason =
      opensFirstProblem(page, pages, paramsByPath) ??
      bindingsProblem(page.spec, paramsByPath, (name) => Object.hasOwn(pageActions, name)) ??
      tabLinkProblem(page.spec, pages, (name) => declaresProfile(id, name, permissions));
    if (reason) throw refuse(`page ${page.path} ${reason}`);
  });
}

function checkedPage(
  moduleId: string,
  permissions: ModulePermissions | undefined,
  page: AppPageDeclaration,
  { canonicalId, capabilityOn, portOf, registrationOf, takesCustomField }: PageRecordChecks,
): CheckedAppPage | string {
  const segments = parseAppPagePath(page.path);
  if (typeof segments === "string") return segments;
  if (page.frame !== "app") return `has frame ${String(page.frame)}, which is not app`;
  const names = paramNamesOf(segments);
  if (page.menu && names.length > 0) return "has a menu entry, but its path has params";
  const menu = checkedMenu(page.menu, moduleId, permissions);
  if (typeof menu === "string") return menu;
  const recordParams = checkedRecordParams(names, page.params, portOf);
  if (typeof recordParams === "string") return recordParams;
  const spec = checkPageSpec(page, "app", portOf, canonicalId, capabilityOn, takesCustomField);
  if (typeof spec === "string") return spec;
  const patternReason = pagePatternProblem(spec, portOf);
  if (patternReason) return patternReason;
  const saveReason = unsaveableFieldProblem(
    spec,
    (recordType, field) =>
      editableFieldsIn(registrationOf(recordType)).includes(field) ||
      takesCustomField(recordType, field),
    portOf,
  );
  if (saveReason) return saveReason;
  const createReason = createRecordProblem(spec, registrationOf);
  if (createReason) return createReason;
  return {
    moduleId,
    path: page.path,
    segments,
    menu,
    recordParams,
    opensFirst: page.opensFirst ?? null,
    spec,
  };
}

/**
 * Why an action's record state cannot be read: a record id param its params lack, a record type its
 * module does not reach, or a field that is missing or cannot decide.
 */
function shownWhenProblem(
  { shownWhen, params }: PageActionRegistration<unknown>,
  portOf: PortOf,
): string | null {
  if (!shownWhen) return null;
  const { recordType, recordIdParam, field } = shownWhen;
  if (params instanceof z.ZodObject && !Object.hasOwn(params.shape, recordIdParam)) {
    return `shown by the record its param ${recordIdParam} names, which its params lack`;
  }
  const port = portOf(recordType);
  if (!port) return `shown by a record of type ${recordType}, ${UNREACHED}`;
  return port.fields.some(({ name }) => name === field)
    ? stateFieldProblem(port, shownWhen)
    : `shown while field ${field} holds values, which ${recordType} does not describe`;
}

function checkedRecordParams(
  names: readonly string[],
  params: AppPageDeclaration["params"],
  portOf: PortOf,
): Record<string, RecordParam> | string {
  const recordParams: Record<string, RecordParam> = {};
  for (const [name, { recordType, field, many = false }] of Object.entries(params ?? {})) {
    if (!names.includes(name)) return `has param ${name}, which its path does not name`;
    if (many && field !== undefined) {
      return `lists param ${name} by field ${field}, which a param listing records cannot; it lists them by id`;
    }
    const port = portOf(recordType);
    if (!port) return `has param ${name} of record type ${recordType}, ${UNREACHED}`;
    const found =
      field === undefined ||
      port.fields.some(
        (described) =>
          described.name === field && described.kind === "text" && described.filterable,
      );
    if (!found)
      return `finds param ${name} by field ${field}, which is no filterable text field of ${recordType}`;
    recordParams[name] = { recordType, field: field ?? null, many, label: port.label };
  }
  return recordParams;
}

/** Whether the module declares `name` among its own profiles, keyed `<module id>.<name>`. */
function declaresProfile(
  moduleId: string,
  name: string,
  permissions: ModulePermissions | undefined,
): boolean {
  return permissions?.profiles?.some(({ key }) => key === `${moduleId}.${name}`) ?? false;
}

function checkedMenu(
  menu: AppPageDeclaration["menu"],
  moduleId: string,
  permissions: ModulePermissions | undefined,
): CheckedAppPage["menu"] | string {
  if (!menu) return null;
  const { label, position, icon, section = "MAIN", requiresProfile } = menu;
  if (position === undefined) return "has a menu entry without a position";
  if (typeof label !== "string") return "has a menu entry with a non-string label";
  const reason = menuProblem(menu);
  if (reason) return reason;
  if (section !== "MAIN" && section !== "MANAGEMENT") {
    return "has a menu entry whose section is not MAIN or MANAGEMENT";
  }
  if (section === "MANAGEMENT" && requiresProfile === undefined) {
    return "has a menu entry in section MANAGEMENT without requiresProfile";
  }
  if (requiresProfile !== undefined) {
    if (typeof requiresProfile !== "string")
      return "has a menu entry with a non-string requiresProfile";
    if (!declaresProfile(moduleId, requiresProfile, permissions)) {
      return "has a menu entry whose requiresProfile does not name a profile declared by the module";
    }
  }
  return {
    label,
    position,
    ...(icon === undefined ? {} : { icon }),
    ...(requiresProfile === undefined ? {} : { requiresProfile }),
  };
}

/**
 * Why a form that saves each change cannot save: one of its fields is not one the record type's
 * updates change, so the save would be refused after the person saw their own edit.
 */
function unsaveableFieldProblem(spec: PageSpec, editable: Editable, portOf: PortOf): string | null {
  for (const [key, element] of Object.entries(spec.elements)) {
    const named = savedFieldsOf(element);
    if (!named) continue;
    const { recordType, fields, prop } = named;
    const field = fields.find((name) => !editable(recordType, name));
    if (field === undefined) continue;
    const label = portOf(recordType)?.label ?? recordType;
    return `element ${key} ${prop} for field ${field}, which ${label}'s updates can't change`;
  }
  return bulkKindProblem(spec, portOf);
}

const BULK_SET_KINDS = ["choice", "person", "date", "boolean", "link"];

/** Why a list's bulk bar cannot set a field: only choice, person, date, checkbox and link fields have a menu. */
function bulkKindProblem(spec: PageSpec, portOf: PortOf): string | null {
  for (const [key, element] of Object.entries(spec.elements)) {
    if (element.type !== "RecordList") continue;
    const { recordType, bulkSetFields = [] } = element.props;
    const described = portOf(recordType)?.fields ?? [];
    const field = bulkSetFields.find(
      (name) => !BULK_SET_KINDS.includes(described.find((one) => one.name === name)?.kind ?? ""),
    );
    if (field !== undefined)
      return `element ${key} sets bulkSetFields for field ${field}, which is no choice, person, date, checkbox or link field`;
  }
  return null;
}

/** The fields an element saves one by one, with how its message names the binding. */
function savedFieldsOf(element: PageElement) {
  if (element.type === "RecordForm" && element.on?.change?.action === "saveField") {
    const { recordType, fields } = element.props;
    return { recordType, fields, prop: "binds change to saveField" };
  }
  if (element.type === "RecordList" && element.props.bulkSetFields) {
    const { recordType, bulkSetFields: fields } = element.props;
    return { recordType, fields, prop: "sets bulkSetFields" };
  }
  return undefined;
}

/** The fields a record type's updates change, or none when the page's module does not reach it. */
function editableFieldsIn(registration: RecordTypeRegistration | undefined): readonly string[] {
  return registration ? editableFieldsOf(registration) : [];
}

/** Why the page that opens in this one's place cannot: its module lacks it, it takes params, or it gives way itself. */
function opensFirstProblem(
  { opensFirst }: CheckedAppPage,
  pages: readonly CheckedAppPage[],
  paramsByPath: ReadonlyMap<string, readonly string[]>,
): string | null {
  if (!opensFirst) return null;
  const reason = navigateProblem({ page: opensFirst.page }, paramsByPath);
  if (reason) return `first ${reason}`;
  // Two pages giving way to each other would never open either.
  return pages.some(({ path, opensFirst: next }) => path === opensFirst.page && next)
    ? `first opens page ${opensFirst.page}, which opens another first`
    : null;
}

/** Why a button cannot do what it asks: open a page its module lacks or with other params, or call an action its module lacks. */
function bindingsProblem(
  spec: PageSpec,
  paramsByPath: ReadonlyMap<string, readonly string[]>,
  registered: (action: string) => boolean,
): string | null {
  for (const [key, element] of Object.entries(spec.elements)) {
    for (const binding of Object.values(element.on ?? {})) {
      const reason = bindingProblem(binding, paramsByPath, registered);
      if (reason) return `element ${key} ${reason}`;
    }
  }
  return null;
}

function bindingProblem(
  binding: PageActionBinding,
  paramsByPath: ReadonlyMap<string, readonly string[]>,
  registered: (action: string) => boolean,
): string | null {
  if (binding.action === "navigate") return navigateProblem(binding.params, paramsByPath);
  if (binding.action !== "call" && binding.action !== "createRecord") return null;
  if (binding.action === "call" && !registered(binding.params.name)) {
    return `calls action ${binding.params.name}, which its module does not register`;
  }
  const { then } = binding.params;
  return then ? navigateProblem(then.navigate, paramsByPath) : null;
}

function navigateProblem(
  { page, params = {} }: { page: string; params?: Record<string, unknown> },
  paramsByPath: ReadonlyMap<string, readonly string[]>,
): string | null {
  const takes = paramsByPath.get(page);
  if (!takes) return `opens page ${page}, which its module does not declare`;
  const gives = Object.keys(params).sort();
  if (gives.join() === [...takes].sort().join()) return null;
  return `opens page ${page} with params ${gives.join(", ") || "none"}, but it takes ${takes.join(", ") || "none"}`;
}
