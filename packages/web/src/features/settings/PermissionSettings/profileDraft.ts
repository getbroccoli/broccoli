import type { PermissionGrantInput, PermissionSettingsQuery } from "@/__generated__/graphql";

import type { PermissionProfile } from "../cache";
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

/** Every object's ticks from a saved profile's grants. */
export function ticksOfProfile(
  profile: PermissionProfile | null,
  objects: readonly ObjectEntry[],
): Record<string, Ticks> {
  return everyObjectTicks(gridGrants(profile?.grants ?? null), objects);
}

/** Every object's ticks from a built-in's code grants, before its stored changes; every row matches code. */
export function codeTicksOfProfile(
  profile: PermissionProfile | null,
  objects: readonly ObjectEntry[],
): Record<string, Ticks> {
  return everyObjectTicks(gridGrants(profile?.codeGrants ?? []), objects);
}

/** The draft grants for every object, ready to save; undefined when the grid matches the loaded profile. */
export function grantInputsOf(
  objects: readonly ObjectEntry[],
  ticks: Record<string, Ticks>,
  savedProfile: PermissionProfile | null,
): PermissionGrantInput[] | undefined {
  return changedGrantsOf(objects, ticks, savedProfile)?.map(toInput);
}

/** The draft's grants as the grid reads them: the loaded ones while the grid matches the loaded profile. */
export function draftGrantsOf(
  objects: readonly ObjectEntry[],
  ticks: Record<string, Ticks>,
  savedProfile: PermissionProfile | null,
): ProfileGrant[] {
  return changedGrantsOf(objects, ticks, savedProfile) ?? gridGrants(savedProfile?.grants ?? null);
}

/** How many fields and objects the draft changes; an unsaved profile counts as one change. */
export function changedCount({
  profile,
  objects,
  label,
  description,
  ticks,
}: {
  profile: PermissionProfile | null;
  objects: readonly ObjectEntry[];
  label: string;
  description: string;
  ticks: Record<string, Ticks>;
}): number {
  if (!profile) return 1;
  return (
    [label !== profile.label, description !== (profile.description ?? "")].filter(Boolean).length +
    changedObjects(objects, ticks, profile)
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

/** The saved grants as the grid reads them, with their field limits; an unknown scope or action is left out. */
export function gridGrants(grants: PermissionProfile["grants"] | null): ProfileGrant[] {
  return (grants ?? []).flatMap(({ object, actions, scope, fields, sensitiveFields }) =>
    isScope(scope)
      ? [
          {
            object,
            actions: actions.filter((action) => isAction(action)),
            scope,
            ...(fields !== null ? { fields: fields.includes("*") ? "*" : fields } : {}),
            ...(sensitiveFields !== null && sensitiveFields.length > 0 ? { sensitiveFields } : {}),
          },
        ]
      : [],
  );
}

/** The grants the draft changes give; undefined when every grid matches the loaded profile. */
function changedGrantsOf(
  objects: readonly ObjectEntry[],
  ticks: Record<string, Ticks>,
  savedProfile: PermissionProfile | null,
): ProfileGrant[] | undefined {
  if (savedProfile && changedObjects(objects, ticks, savedProfile) === 0) return undefined;
  return objects.flatMap((object) =>
    grantsOf(object.object, offeredTicks(ticks[object.object] ?? {}, object)),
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

/** The ticks without actions or fields the catalog no longer offers, so a save never resubmits one. */
function offeredTicks(ticks: Ticks, object: ObjectEntry): Ticks {
  const offered = new Set(object.actions);
  const ordinary = new Set(
    object.fields.filter((field) => !field.sensitive).map(({ name }) => name),
  );
  const sensitive = new Set(
    object.fields.filter((field) => field.sensitive).map(({ name }) => name),
  );
  const kept: Ticks = {};
  for (const scope of SCOPES) {
    const ticked = ticks[scope];
    if (ticked) kept[scope] = ticked.filter((action) => offered.has(action));
  }
  const fields = SCOPES.flatMap((scope) => {
    const row = ticks.fields?.[scope];
    if (!row) return [];
    return [
      [
        scope,
        {
          edit: row.edit === "*" ? "*" : row.edit.filter((name) => ordinary.has(name)),
          sensitiveView: row.sensitiveView.filter((name) => sensitive.has(name)),
          sensitiveEdit: row.sensitiveEdit.filter((name) => sensitive.has(name)),
        },
      ] as const,
    ];
  });
  return fields.length > 0 ? { ...kept, fields: Object.fromEntries(fields) } : kept;
}

function toInput({
  object,
  actions,
  scope,
  fields,
  sensitiveFields,
}: ProfileGrant): PermissionGrantInput {
  return {
    object,
    actions: [...actions],
    scope,
    ...(fields !== undefined ? { fields: fields === "*" ? ["*"] : [...fields] } : {}),
    ...(sensitiveFields !== undefined && sensitiveFields.length > 0
      ? { sensitiveFields: [...sensitiveFields] }
      : {}),
  };
}
