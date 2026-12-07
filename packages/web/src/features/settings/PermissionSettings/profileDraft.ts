import type { PermissionGrantInput, PermissionSettingsQuery } from "@/__generated__/graphql";

import type { PermissionProfile } from "../cache";
import {
  grantsOf,
  type ProfileGrant,
  type RecordAction,
  type Scope,
  ticksOf,
  type Ticks,
} from "./profileGrid";

type ObjectEntry = PermissionSettingsQuery["permissionProfiles"]["objects"][number];

const ACTIONS: readonly RecordAction[] = ["create", "read", "update", "delete", "act_as"];
const SCOPES: readonly Scope[] = ["self", "direct_reports", "all_reports", "managers", "all"];

/** Every object's ticks from a saved profile's grants. */
export function ticksOfProfile(
  profile: PermissionProfile | null,
  objects: readonly ObjectEntry[],
): Record<string, Ticks> {
  const grants = gridGrants(profile);
  return Object.fromEntries(objects.map(({ object }) => [object, ticksOf(object, grants)]));
}

/** The draft grants for every object, ready to save. */
export function grantInputsOf(
  objects: readonly ObjectEntry[],
  ticks: Record<string, Ticks>,
): PermissionGrantInput[] {
  return objects.flatMap(({ object }) => grantsOf(object, ticks[object] ?? {})).map(toInput);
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
  const saved = ticksOfProfile(profile, objects);
  return [
    label !== profile.label,
    description !== (profile.description ?? ""),
    ...objects.map(
      ({ object }) =>
        JSON.stringify(grantsOf(object, ticks[object] ?? {})) !==
        JSON.stringify(grantsOf(object, saved[object] ?? {})),
    ),
  ].filter(Boolean).length;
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

function toInput({ object, actions, scope, fields }: ProfileGrant): PermissionGrantInput {
  return {
    object,
    actions: [...actions],
    scope,
    ...(fields && { fields: fields === "*" ? ["*"] : [...fields] }),
  };
}
