import type { PermissionSettingsQuery } from "@/__generated__/graphql";

import { selectableFields } from "../fieldsLabel";
import { objectLabel } from "../objectLabel";
import { PermissionGrid } from "../PermissionGrid";
import { toggleTick } from "../profileDraft";
import { resetRow, toggleEditField, toggleSensitiveField, type Ticks } from "../profileGrid";

type ObjectEntry = PermissionSettingsQuery["permissionProfiles"]["objects"][number];

/** One change to an object's ticks, by the object it belongs to. */
export type ChangeTicks = (object: string, change: (ticks: Ticks) => Ticks) => void;

type Props = {
  objects: readonly ObjectEntry[];
  ticks: Record<string, Ticks>;
  /** A built-in's code ticks by object, so its rows show Edited and Reset to built-in; empty for a custom profile. */
  codeTicks: Record<string, Ticks>;
  disabled: boolean;
  onChange: ChangeTicks;
};

/** One grid per object, each passing its ticks' changes back by object. */
export function ObjectGrids({ objects, ticks, codeTicks, disabled, onChange }: Props) {
  return objects.map((entry) => (
    <section key={entry.object} className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{objectLabel(entry.object)}</h3>
      <PermissionGrid
        object={entry}
        ticks={ticks[entry.object] ?? {}}
        codeTicks={codeTicks[entry.object]}
        disabled={disabled}
        onResetRow={(scope) =>
          onChange(entry.object, (current) =>
            resetRow(current, codeTicks[entry.object] ?? {}, scope),
          )
        }
        onToggle={(scope, action, checked) =>
          onChange(entry.object, (current) => toggleTick(current, scope, action, checked))
        }
        onToggleEdit={(scope, field, checked) =>
          onChange(entry.object, (current) =>
            toggleEditField(
              current,
              scope,
              field,
              checked,
              selectableFields(scope, entry.fields)
                .filter((one) => !one.sensitive)
                .map(({ name }) => name),
            ),
          )
        }
        onToggleSensitive={(scope, column, field, checked) =>
          onChange(entry.object, (current) =>
            toggleSensitiveField(current, scope, column, field, checked),
          )
        }
      />
    </section>
  ));
}
