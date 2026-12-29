import { useRef, useState } from "react";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";

import type { PermissionProfile } from "../../cache";
import { groupsOf, type EditorItem, type EditorSelection } from "../editorItems";
import type { ProfileGrant, Ticks } from "../profileGrid";
import { ObjectList } from "./ObjectList";
import { ObjectPanel, type ChangeTicks } from "./ObjectPanel";

type ObjectEntry = PermissionSettingsQuery["permissionProfiles"]["objects"][number];
type OperationEntry = PermissionSettingsQuery["permissionProfiles"]["operations"][number];

type Props = {
  objects: readonly ObjectEntry[];
  /** Every operation the editor offers, in the server's order. */
  operations: readonly OperationEntry[];
  /** The draft's ticks by object, which the list's summaries follow as boxes are ticked. */
  ticks: Record<string, Ticks>;
  /** The draft's record-restricted and other grants, kept beside the grid. */
  extraGrants: readonly ProfileGrant[];
  /** A built-in's code ticks by object; empty for a custom profile. */
  codeTicks: Record<string, Ticks>;
  profile: PermissionProfile | null;
  /** The draft's allowed operations. */
  allowed: readonly string[];
  disabled: boolean;
  onChange: ChangeTicks;
  onRemoveExtraGrant: (grant: ProfileGrant) => void;
  onToggle: (operation: string, allowed: boolean) => void;
  onReset: (operation: string) => void;
};

/**
 * The editor's two columns: the objects and operations grouped by module, and the selected item's
 * grid or Allowed panel. It opens on the first object in catalog order, and Hide no access only
 * shortens the list, so a hidden item stays in the panel.
 */
export function ObjectBrowser({
  objects,
  operations,
  ticks,
  extraGrants,
  codeTicks,
  profile,
  allowed,
  disabled,
  onChange,
  onRemoveExtraGrant,
  onToggle,
  onReset,
}: Props) {
  // The selection and Hide no access are UI only: the draft would not survive a reload anyway.
  const [selected, setSelected] = useState<EditorSelection | null>(() =>
    objects[0] ? { kind: "object", key: objects[0].object } : null,
  );
  const [hideNoAccess, setHideNoAccess] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const select = (item: EditorItem) => {
    setSelected({ kind: item.kind, key: item.key });
    // At 390 px the panel sits below the list, so picking an item brings it into view.
    panel.current?.scrollIntoView({ block: "nearest" });
  };
  const draft = { ticks, operations: allowed, extraGrants };
  const groups = groupsOf(objects, operations, draft, false);
  const shownGroups = hideNoAccess ? groupsOf(objects, operations, draft, true) : groups;
  const chosen = groups
    .flatMap((group) => group.items.map((item) => ({ caption: group.label, item })))
    .find(({ item }) => item.kind === selected?.kind && item.key === selected?.key);
  const caption = chosen?.caption ?? "";
  const object = chosen?.item.kind === "object" ? objectOf(objects, chosen.item.key) : undefined;
  const operation =
    chosen?.item.kind === "operation" ? operationOf(operations, chosen.item.key) : undefined;

  return (
    <div className="overflow-hidden rounded-xl border border-border md:grid md:grid-cols-[16rem_minmax(0,1fr)]">
      <ObjectList
        groups={shownGroups}
        selected={selected}
        hideNoAccess={hideNoAccess}
        unavailable={unavailableOperations(profile, operations)}
        onSelect={select}
        onHideNoAccess={setHideNoAccess}
      />
      <div ref={panel} className="min-w-0 p-4">
        {object && (
          <ObjectPanel
            caption={caption}
            object={object}
            objects={objects}
            ticks={ticks[object.object] ?? {}}
            extraGrants={extraGrants}
            codeTicks={codeTicks[object.object]}
            disabled={disabled}
            onChange={onChange}
            onRemoveExtraGrant={onRemoveExtraGrant}
          />
        )}
        {operation && (
          <ObjectPanel
            caption={caption}
            operation={operation}
            profile={profile}
            allowed={allowed}
            disabled={disabled}
            onToggle={(checked) => onToggle(operation.key, checked)}
            onReset={() => onReset(operation.key)}
          />
        )}
      </div>
    </div>
  );
}

function objectOf(objects: readonly ObjectEntry[], key: string): ObjectEntry | undefined {
  return objects.find((entry) => entry.object === key);
}

function operationOf(
  operations: readonly OperationEntry[],
  key: string,
): OperationEntry | undefined {
  return operations.find((entry) => entry.key === key);
}

/** The stored operations no module offers any more, which a save keeps and the editor can only show. */
function unavailableOperations(
  profile: PermissionProfile | null,
  operations: readonly OperationEntry[],
): string[] {
  const offered = new Set(operations.map(({ key }) => key));
  return (profile?.operations ?? []).filter((operation) => !offered.has(operation));
}
