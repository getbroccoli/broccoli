import type { PermissionGrantInput, PermissionSettingsQuery } from "@/__generated__/graphql";

import type { PermissionProfile } from "../cache";
import { canonicalOnlyRecords, otherGrants, restrictedGrants } from "./grantExtras";
import {
  ACTIONS,
  clearSensitiveFields,
  grantsOf,
  type ProfileGrant,
  type RecordAction,
  SCOPES,
  type Scope,
  ticksOf,
  type Ticks,
} from "./profileGrid";

type ObjectEntry = PermissionSettingsQuery["permissionProfiles"]["objects"][number];

/** Every object's ticks from a saved profile's grid grants; restricted and other grants are not ticks. */
export function ticksOfProfile(
  profile: PermissionProfile | null,
  objects: readonly ObjectEntry[],
): Record<string, Ticks> {
  return everyObjectTicks(gridOnlyGrants(profile?.grants ?? null, objects), objects);
}

/** Every object's ticks from a built-in's code grants, before its stored changes; every row matches code. */
export function codeTicksOfProfile(
  profile: PermissionProfile | null,
  objects: readonly ObjectEntry[],
): Record<string, Ticks> {
  return everyObjectTicks(gridOnlyGrants(profile?.codeGrants ?? [], objects), objects);
}

/**
 * The grants the grid cannot show, ready to keep beside its ticks: the record-restricted grants first,
 * then the other grants on unoffered objects or actions, Add outside Everyone, or malformed limits.
 */
export function extraGrantsOf(
  profile: Pick<PermissionProfile, "grants"> | null,
  objects: readonly ObjectEntry[],
): ProfileGrant[] {
  const grants = gridGrants(profile?.grants ?? null);
  return [...restrictedGrants(grants), ...otherGrants(grants, objects)];
}

/** The list without the first grant canonically equal to `grant`, ignoring list and object-key orders. */
export function withoutGrant(list: readonly ProfileGrant[], grant: ProfileGrant): ProfileGrant[] {
  const target = canonicalGrant(grant);
  const index = list.findIndex((one) => canonicalGrant(one) === target);
  return index === -1 ? [...list] : [...list.slice(0, index), ...list.slice(index + 1)];
}

/** The draft grants for every object, ready to save; undefined when they match the loaded profile. */
export function grantInputsOf(
  objects: readonly ObjectEntry[],
  ticks: Record<string, Ticks>,
  savedProfile: PermissionProfile | null,
  extra: readonly ProfileGrant[] = extraGrantsOf(savedProfile, objects),
): PermissionGrantInput[] | undefined {
  return changedGrantsOf(objects, ticks, savedProfile, extra)?.map(toInput);
}

/** The complete draft grants (grid ticks then extras); undefined when they match the loaded profile. */
export function changedGrantsOf(
  objects: readonly ObjectEntry[],
  ticks: Record<string, Ticks>,
  savedProfile: PermissionProfile | null,
  extra: readonly ProfileGrant[] = extraGrantsOf(savedProfile, objects),
): ProfileGrant[] | undefined {
  const draft = completeGrants(objects, ticks, extra);
  if (!savedProfile) return draft;
  return sameGrantLists(draft, gridGrants(savedProfile.grants)) ? undefined : draft;
}

/** How many fields and objects the draft changes, plus one when its extras differ; an unsaved profile counts as one change. */
export function changedCount({
  profile,
  objects,
  label,
  description,
  ticks,
  extraGrants = extraGrantsOf(profile, objects),
}: {
  profile: PermissionProfile | null;
  objects: readonly ObjectEntry[];
  label: string;
  description: string;
  ticks: Record<string, Ticks>;
  extraGrants?: readonly ProfileGrant[];
}): number {
  if (!profile) return 1;
  const extrasChanged = !sameGrantLists(extraGrants, extraGrantsOf(profile, objects));
  return (
    [label !== profile.label, description !== (profile.description ?? "")].filter(Boolean).length +
    changedObjects(objects, ticks, profile) +
    (extrasChanged ? 1 : 0)
  );
}

/** The row's ticks with one action ticked or unticked; unticking View or Edit clears its sensitive ticks. */
export function toggleTick(
  ticks: Ticks,
  scope: Scope,
  action: RecordAction,
  checked: boolean,
): Ticks {
  const held = (ticks[scope] ?? []).filter((one) => one !== action);
  const next = { ...ticks, [scope]: checked ? [...held, action] : held };
  return checked ? next : clearSensitiveFields(next, scope, action);
}

/** The draft operations with one allowed or not, in the order the draft already had. */
export function toggleOperation(
  operations: readonly string[],
  operation: string,
  allowed: boolean,
): string[] {
  const held = operations.filter((one) => one !== operation);
  return allowed ? [...held, operation] : held;
}

/** Whether a built-in's operation differs from code's; a custom profile has no code to differ from. */
export function operationEdited(
  profile: { builtIn: boolean; codeOperations: readonly string[] },
  operations: readonly string[],
  operation: string,
): boolean {
  return (
    profile.builtIn && operations.includes(operation) !== profile.codeOperations.includes(operation)
  );
}

/** The draft operations with one put back to code's choice. */
export function resetOperation(
  operations: readonly string[],
  operation: string,
  codeOperations: readonly string[],
): string[] {
  return toggleOperation(operations, operation, codeOperations.includes(operation));
}

/** The draft operations to save; undefined when the draft keeps the stored ones the editor offers. */
export function operationInputsOf(
  operations: readonly string[],
  savedProfile: Pick<PermissionProfile, "operations"> | null,
): string[] | undefined {
  const saved = savedProfile?.operations ?? [];
  return sameOperations(operations, saved) ? undefined : [...operations];
}

/** A profile's stored operations as the editor offers them, without the ones no module offers any more. */
export function offeredOperations(
  profile: Pick<PermissionProfile, "operations"> | null,
  catalog: readonly string[],
): string[] {
  const offered = new Set(catalog);
  return (profile?.operations ?? []).filter((operation) => offered.has(operation));
}

/** The saved grants as the editor reads them, with their field and record limits; an unknown scope or action is left out. */
export function gridGrants(grants: PermissionProfile["grants"] | null): ProfileGrant[] {
  return (grants ?? []).flatMap(
    ({ object, actions, scope, fields, sensitiveFields, onlyRecords }) =>
      isScope(scope)
        ? [
            {
              object,
              actions: actions.filter((action) => isAction(action)),
              scope,
              ...(fields !== null ? { fields: fields.includes("*") ? "*" : fields } : {}),
              ...(sensitiveFields !== null && sensitiveFields.length > 0
                ? { sensitiveFields }
                : {}),
              ...(onlyRecords != null
                ? { onlyRecords: onlyRecords as ProfileGrant["onlyRecords"] }
                : {}),
            },
          ]
        : [],
  );
}

/** How many objects' grids differ from the loaded profile's; a change the catalog hides is no change. */
function changedObjects(
  objects: readonly ObjectEntry[],
  ticks: Record<string, Ticks>,
  profile: PermissionProfile,
): number {
  const saved = ticksOfProfile(profile, objects);
  return objects.filter(
    (object) =>
      comparableGrants(
        grantsOf(object.object, offeredTicks(ticks[object.object] ?? {}, object)),
      ) !==
      comparableGrants(grantsOf(object.object, offeredTicks(saved[object.object] ?? {}, object))),
  ).length;
}

/** Grants as comparable text: a named selection ignores field order, while `"*"` stays distinct from any list. */
function comparableGrants(grants: readonly ProfileGrant[]): string {
  return JSON.stringify(
    grants.map(({ object, actions, scope, fields, sensitiveFields }) => ({
      object,
      actions,
      scope,
      fields: fields === undefined || fields === "*" ? fields : fields.toSorted(),
      sensitiveFields: sensitiveFields?.toSorted(),
    })),
  );
}

function everyObjectTicks(
  grants: readonly ProfileGrant[],
  objects: readonly ObjectEntry[],
): Record<string, Ticks> {
  return Object.fromEntries(objects.map(({ object }) => [object, ticksOf(object, grants)]));
}

/** Whether two lists hold the same operations, ignoring their order. */
function sameOperations(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((operation) => right.includes(operation));
}

function isAction(value: string): value is RecordAction {
  return ACTIONS.includes(value as RecordAction);
}

function isScope(value: string): value is Scope {
  return SCOPES.includes(value as Scope);
}

/** The ticks without actions the catalog no longer offers, so a save never resubmits one; a field name outside its list stays, since it came from the stored grants. */
function offeredTicks(ticks: Ticks, object: ObjectEntry): Ticks {
  const offered = new Set(object.actions);
  const kept: Ticks = {};
  for (const scope of SCOPES) {
    const ticked = ticks[scope];
    if (ticked) kept[scope] = ticked.filter((action) => offered.has(action));
  }
  const fields = SCOPES.flatMap((scope) => {
    const row = ticks.fields?.[scope];
    if (!row) return [];
    return [[scope, row] as const];
  });
  return fields.length > 0 ? { ...kept, fields: Object.fromEntries(fields) } : kept;
}

function toInput({
  object,
  actions,
  scope,
  fields,
  sensitiveFields,
  onlyRecords,
}: ProfileGrant): PermissionGrantInput {
  return {
    object,
    actions: [...actions],
    scope,
    ...(fields !== undefined ? { fields: fields === "*" ? ["*"] : [...fields] } : {}),
    ...(sensitiveFields !== undefined && sensitiveFields.length > 0
      ? { sensitiveFields: [...sensitiveFields] }
      : {}),
    ...(onlyRecords !== undefined ? { onlyRecords } : {}),
  };
}

/** The complete draft grants: the grid's grants in catalog order, then the extra grants. */
function completeGrants(
  objects: readonly ObjectEntry[],
  ticks: Record<string, Ticks>,
  extra: readonly ProfileGrant[],
): ProfileGrant[] {
  const grid = objects.flatMap((object) =>
    grantsOf(object.object, offeredTicks(ticks[object.object] ?? {}, object)),
  );
  return [...grid, ...extra];
}

/** The saved grants the grid reads: all of them except the restricted and other grants kept beside it. */
function gridOnlyGrants(
  grants: PermissionProfile["grants"] | null,
  objects: readonly ObjectEntry[],
): ProfileGrant[] {
  const parsed = gridGrants(grants);
  const extras = new Set(
    [...restrictedGrants(parsed), ...otherGrants(parsed, objects)].map(canonicalGrant),
  );
  return parsed.filter((grant) => !extras.has(canonicalGrant(grant)));
}

/** Whether two grant lists hold the same grants, ignoring order, keys and list value orders. */
function sameGrantLists(left: readonly ProfileGrant[], right: readonly ProfileGrant[]): boolean {
  if (left.length !== right.length) return false;
  const leftKeys = left.map(canonicalGrant).toSorted();
  const rightKeys = right.map(canonicalGrant).toSorted();
  return leftKeys.every((key, index) => key === rightKeys[index]);
}

/** One grant as comparable text, ignoring list orders and `onlyRecords` key and value orders. */
function canonicalGrant({
  object,
  actions,
  scope,
  fields,
  sensitiveFields,
  onlyRecords,
}: ProfileGrant): string {
  return JSON.stringify({
    object,
    scope,
    actions: [...actions].toSorted(),
    fields: fields === "*" ? "*" : fields === undefined ? null : [...fields].toSorted(),
    sensitiveFields: [...(sensitiveFields ?? [])].toSorted(),
    ...(onlyRecords === undefined ? {} : { onlyRecords: canonicalOnlyRecords(onlyRecords) }),
  });
}
