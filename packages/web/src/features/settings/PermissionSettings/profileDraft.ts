import type { PermissionGrantInput, PermissionSettingsQuery } from "@/__generated__/graphql";

import type { PermissionProfile } from "../cache";
import {
  ACTIONS,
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
  const grants = gridGrants(profile);
  return Object.fromEntries(objects.map(({ object }) => [object, ticksOf(object, grants)]));
}

/** The draft grants for every object, ready to save; undefined when the grid matches the loaded profile. */
export function grantInputsOf(
  objects: readonly ObjectEntry[],
  ticks: Record<string, Ticks>,
  savedProfile: PermissionProfile | null,
): PermissionGrantInput[] | undefined {
  if (savedProfile && changedObjects(objects, ticks, savedProfile) === 0) return undefined;
  return objects
    .flatMap(({ object, actions }) => grantsOf(object, offeredTicks(ticks[object] ?? {}, actions)))
    .map(toInput);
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

/** The row's ticks with one action ticked or unticked. */
export function toggleTick(
  ticks: Ticks,
  scope: Scope,
  action: RecordAction,
  checked: boolean,
): Ticks {
  const held = (ticks[scope] ?? []).filter((one) => one !== action);
  return { ...ticks, [scope]: checked ? [...held, action] : held };
}

/** How many objects' grids differ from the loaded profile's. */
function changedObjects(
  objects: readonly ObjectEntry[],
  ticks: Record<string, Ticks>,
  profile: PermissionProfile,
): number {
  const saved = ticksOfProfile(profile, objects);
  return objects.filter(
    ({ object }) =>
      JSON.stringify(grantsOf(object, ticks[object] ?? {})) !==
      JSON.stringify(grantsOf(object, saved[object] ?? {})),
  ).length;
}

/** The saved grants as the grid reads them; the server validated them, and an unknown one is left out. */
function gridGrants(profile: PermissionProfile | null): ProfileGrant[] {
  return (profile?.grants ?? []).flatMap(({ object, actions, scope }) =>
    isScope(scope)
      ? [{ object, actions: actions.filter((action) => isAction(action)), scope }]
      : [],
  );
}

function isAction(value: string): value is RecordAction {
  return ACTIONS.includes(value as RecordAction);
}

function isScope(value: string): value is Scope {
  return SCOPES.includes(value as Scope);
}

/** The ticks without actions the catalog hides for the object, so a save never resubmits one. */
function offeredTicks(ticks: Ticks, actions: readonly string[]): Ticks {
  const offered = new Set(actions);
  const kept: Ticks = {};
  for (const scope of SCOPES) {
    const ticked = ticks[scope];
    if (ticked) kept[scope] = ticked.filter((action) => offered.has(action));
  }
  return kept;
}

function toInput({ object, actions, scope, fields }: ProfileGrant): PermissionGrantInput {
  return {
    object,
    actions: [...actions],
    scope,
    ...(fields && { fields: fields === "*" ? ["*"] : [...fields] }),
  };
}
