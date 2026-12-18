import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import type { PermissionProfile } from "../../cache";
import { selectableFields } from "../fieldsLabel";
import { otherGrants, restrictedGrants } from "../grantExtras";
import { otherGrantLabel, restrictedGrantLabel } from "../grantLabel";
import { objectLabel } from "../objectLabel";
import { operationLabel } from "../operationLabels";
import { PermissionGrid } from "../PermissionGrid";
import { toggleTick } from "../profileDraft";
import {
  type ProfileGrant,
  resetRow,
  toggleEditField,
  toggleSensitiveField,
  type Scope,
  type Ticks,
} from "../profileGrid";
import { AllowedPanel } from "./AllowedPanel";
import { GrantList } from "./GrantList";

type ObjectEntry = PermissionSettingsQuery["permissionProfiles"]["objects"][number];
type OperationEntry = PermissionSettingsQuery["permissionProfiles"]["operations"][number];

/** One change to an object's ticks, by the object it belongs to. */
export type ChangeTicks = (object: string, change: (ticks: Ticks) => Ticks) => void;

type Props = (
  | {
      object: ObjectEntry;
      objects: readonly ObjectEntry[];
      ticks: Ticks;
      /** The profile's record-restricted and other grants, kept beside the grid. */
      extraGrants: readonly ProfileGrant[];
      /** A built-in's code ticks, so its rows show Edited and Reset to built-in; undefined for a custom profile. */
      codeTicks: Ticks | undefined;
      onChange: ChangeTicks;
      onRemoveExtraGrant: (grant: ProfileGrant) => void;
    }
  | {
      operation: OperationEntry;
      profile: PermissionProfile | null;
      /** The draft's allowed operations. */
      allowed: readonly string[];
      onToggle: (allowed: boolean) => void;
      onReset: () => void;
    }
) & {
  /** The group the selected item belongs to, as the left list captions it. */
  caption: string;
  disabled: boolean;
};

/** The selected item's panel: one object's grid, or one operation's Allowed checkbox, under its group's caption. */
export function ObjectPanel(props: Props) {
  const caption = (
    <p className="text-[11px] tracking-wide text-muted-foreground">{props.caption}</p>
  );

  if ("object" in props) {
    const {
      object,
      objects,
      ticks,
      extraGrants,
      codeTicks,
      disabled,
      onChange,
      onRemoveExtraGrant,
    } = props;
    const restricted = restrictedGrants(extraGrants);
    const others = otherGrants(extraGrants, objects);
    return (
      <section className="flex min-w-0 flex-col gap-2">
        {caption}
        <h3 className="text-sm font-semibold">{objectLabel(object.object)}</h3>
        <PermissionGrid
          key={object.object}
          object={object}
          ticks={ticks}
          codeTicks={codeTicks}
          disabled={disabled}
          onResetRow={(scope) =>
            onChange(object.object, (current) => resetRow(current, codeTicks ?? {}, scope))
          }
          onToggle={(scope, action, checked) =>
            onChange(object.object, (current) => toggleTick(current, scope, action, checked))
          }
          onToggleEdit={(scope, field, checked) =>
            onChange(object.object, (current) =>
              toggleEditField(current, scope, field, checked, selectableFieldNames(scope, object)),
            )
          }
          onToggleSensitive={(scope, column, field, checked) =>
            onChange(object.object, (current) =>
              toggleSensitiveField(current, scope, column, field, checked),
            )
          }
        />
        <p className="text-xs text-muted-foreground">{t("settings.permissions.gridNote")}</p>
        <GrantList
          titleKey="settings.permissions.recordRestrictions.title"
          noteKey="settings.permissions.recordRestrictions.note"
          rows={restricted.map((grant) => ({
            label: restrictedGrantLabel(grant, objects),
            onRemove: () => onRemoveExtraGrant(grant),
          }))}
          disabled={disabled}
        />
        <GrantList
          titleKey="settings.permissions.otherGrants.title"
          noteKey="settings.permissions.otherGrants.note"
          rows={others.map((grant) => ({
            label: otherGrantLabel(grant),
            onRemove: () => onRemoveExtraGrant(grant),
          }))}
          disabled={disabled}
        />
      </section>
    );
  }

  const { operation, profile, allowed, disabled, onToggle, onReset } = props;
  return (
    <section className="flex min-w-0 flex-col gap-2">
      {caption}
      <h3 className="text-sm font-semibold">{operationLabel(operation)}</h3>
      <AllowedPanel
        entry={operation}
        profile={profile}
        operations={allowed}
        disabled={disabled}
        onToggle={onToggle}
        onReset={onReset}
      />
    </section>
  );
}

/** The fields an Edit tick may set on a row: the ordinary ones it offers, without the sensitive. */
function selectableFieldNames(scope: Scope, object: ObjectEntry): string[] {
  return selectableFields(scope, object.fields)
    .filter((field) => !field.sensitive)
    .map(({ name }) => name);
}
