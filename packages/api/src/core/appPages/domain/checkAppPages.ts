import type { AppPageDeclaration, PageActionRegistration } from "@getbroccoli/sdk/module";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";
import type { PageActionBinding, PageSpec } from "@getbroccoli/web-sdk/pages";

import {
  canonicalIdOf,
  checkPageSpec,
  menuProblem,
  type PageModule,
  type PortOf,
  type RecordCapabilityOn,
  reachedRegistrations,
  UNREACHED,
} from "../../processes";
import { editableFieldsOf } from "../../records";
import { checkEach, collectProblems, isNamespacedBy, moduleProblem } from "../../../utils";
import { pagePatternProblem } from "./pagePatternProblem";
import { addressShapeOf, paramNamesOf, parseAppPagePath, type PathSegment } from "./appPagePath";

/** A module as the check reads it: its record types, the app pages it declares and the page actions it registers. */
export interface AppPageModule extends PageModule {
  appPages?: readonly AppPageDeclaration[];
  pageActions?: Readonly<Record<string, PageActionRegistration<unknown>>>;
}

/** A param that addresses a record: by its id, or by the value of `field`. */
export interface RecordParam {
  recordType: string;
  field: string | null;
}

/** Reads the fields a record type's updates may change, if its module reaches it. */
type EditableFieldsOf = (recordType: string) => readonly string[];

/** A module's app page as checked at startup, with its path and spec parsed. */
export interface CheckedAppPage {
  moduleId: string;
  path: string;
  segments: readonly PathSegment[];
  menu: NonNullable<AppPageDeclaration["menu"]> | null;
  /** The params that address a record, by name; the other params are plain text. */
  recordParams: Readonly<Record<string, RecordParam>>;
  spec: PageSpec;
}

/**
 * Refuses, naming the module and its page or element, an app page that could not open: a path
 * Broccoli cannot route or another page already answers, a menu entry on a page with params, a
 * param that cannot find its record, a spec the catalog refuses, or a button opening a page or
 * calling an action its module lacks. Returns the pages checked.
 */
export function checkAppPages(modules: readonly AppPageModule[]): CheckedAppPage[] {
  const reachedBy = reachedRegistrations(modules);
  const canonicalId = canonicalIdOf(modules);
  const shapes = new Map<string, { moduleId: string; path: string }>();
  return checkEach(modules, (module) => {
    const refuse = (reason: string) => moduleProblem(module.id, reason);
    const problems = collectProblems();
    // One more dot would let a module whose id extends this one's register the same name.
    problems.check(() =>
      checkEach(Object.keys(module.pageActions ?? {}), (name) => {
        if (!isNamespacedBy(module.id, name)) {
          throw refuse(`registers page action ${name}, which must be named ${module.id}.<name>`);
        }
      }),
    );
    const reached = (recordType: string) => reachedBy(module)(recordType);
    const portOf: PortOf = (recordType) => reached(recordType)?.port;
    const editableFields: EditableFieldsOf = (recordType) => editableFieldsIn(reached(recordType));
    const capabilityOn: RecordCapabilityOn = (recordType, capability) =>
      reached(recordType)?.[capability] === true;
    const takesCustomFields = (recordType: string) =>
      reached(recordType)?.customFields !== undefined;
    const pages =
      problems.check(() =>
        checkEach(module.appPages ?? [], (page) => {
          const checked = checkedPage(
            module.id,
            page,
            portOf,
            editableFields,
            canonicalId,
            capabilityOn,
            takesCustomFields,
          );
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
    checkBindings(pages, module.pageActions ?? {}, refuse);
    return pages;
  }).flat();
}

function checkBindings(
  pages: readonly CheckedAppPage[],
  actions: Readonly<Record<string, unknown>>,
  refuse: (reason: string) => Error,
): void {
  const paramsByPath = new Map(pages.map((page) => [page.path, paramNamesOf(page.segments)]));
  checkEach(pages, (page) => {
    const reason = bindingsProblem(page.spec, paramsByPath, (name) => Object.hasOwn(actions, name));
    if (reason) throw refuse(`page ${page.path} ${reason}`);
  });
}

function checkedPage(
  moduleId: string,
  page: AppPageDeclaration,
  portOf: PortOf,
  editableFields: EditableFieldsOf,
  canonicalId: ReturnType<typeof canonicalIdOf>,
  capabilityOn: RecordCapabilityOn,
  takesCustomFields: (recordType: string) => boolean,
): CheckedAppPage | string {
  const segments = parseAppPagePath(page.path);
  if (typeof segments === "string") return segments;
  if (page.frame !== "app") return `has frame ${String(page.frame)}, which is not app`;
  const names = paramNamesOf(segments);
  if (page.menu && names.length > 0) return "has a menu entry, but its path has params";
  if (page.menu && page.menu.position === undefined) return "has a menu entry without a position";
  const menuReason = menuProblem(page.menu);
  if (menuReason) return menuReason;
  const recordParams: Record<string, RecordParam> = {};
  for (const [name, { recordType, field }] of Object.entries(page.params ?? {})) {
    if (!names.includes(name)) return `has param ${name}, which its path does not name`;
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
    recordParams[name] = { recordType, field: field ?? null };
  }
  const spec = checkPageSpec(page, "app", portOf, canonicalId, capabilityOn, takesCustomFields);
  if (typeof spec === "string") return spec;
  const patternReason = pagePatternProblem(spec, portOf);
  if (patternReason) return patternReason;
  const saveReason = unsaveableFieldProblem(spec, editableFields, portOf);
  if (saveReason) return saveReason;
  return { moduleId, path: page.path, segments, menu: page.menu ?? null, recordParams, spec };
}

/**
 * Why a form that saves each change cannot save: one of its fields is not one the record type's
 * updates change, so the save would be refused after the person saw their own edit.
 */
function unsaveableFieldProblem(
  spec: PageSpec,
  editableFields: EditableFieldsOf,
  portOf: PortOf,
): string | null {
  for (const [key, element] of Object.entries(spec.elements)) {
    if (element.type !== "RecordForm" || element.on?.change?.action !== "saveField") continue;
    const { recordType, fields } = element.props;
    const field = fields.find((name) => !editableFields(recordType).includes(name));
    if (field === undefined) continue;
    const label = portOf(recordType)?.label ?? recordType;
    return `element ${key} binds change to saveField for field ${field}, which ${label}'s updates can't change`;
  }
  return null;
}

/** The fields a record type's updates change, or none when the page's module does not reach it. */
function editableFieldsIn(registration: RecordTypeRegistration | undefined): readonly string[] {
  return registration ? editableFieldsOf(registration) : [];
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
  if (binding.action === "call") {
    const { name, then } = binding.params;
    if (!registered(name)) return `calls action ${name}, which its module does not register`;
    return then ? navigateProblem(then.navigate, paramsByPath) : null;
  }
  return binding.action === "navigate" ? navigateProblem(binding.params, paramsByPath) : null;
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
