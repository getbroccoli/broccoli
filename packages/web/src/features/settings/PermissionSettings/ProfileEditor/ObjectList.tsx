import { Checkbox, cn } from "@broccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { EditorGroup, EditorItem, EditorSelection } from "../editorItems";

type Props = {
  groups: readonly EditorGroup[];
  /** The item the panel shows, which stays open even when Hide no access hides it here. */
  selected: EditorSelection | null;
  hideNoAccess: boolean;
  /** The operations the profile stores that no module offers any more. */
  unavailable: readonly string[];
  onSelect: (item: EditorItem) => void;
  onHideNoAccess: (hide: boolean) => void;
};

/** The editor's left list: a dot and what it reaches beside each object and operation, in groups by module. */
export function ObjectList({
  groups,
  selected,
  hideNoAccess,
  unavailable,
  onSelect,
  onHideNoAccess,
}: Props) {
  const pressed = (item: EditorItem) => item.kind === selected?.kind && item.key === selected.key;

  return (
    <nav className="max-h-64 overflow-y-auto border-b border-border bg-muted/40 md:max-h-none md:border-r md:border-b-0">
      <label className="flex items-center gap-2 px-3 py-2.5 text-sm">
        <Checkbox
          checked={hideNoAccess}
          onCheckedChange={(checked: boolean) => onHideNoAccess(checked)}
        />
        <span>{t("settings.permissions.hideNoAccess")}</span>
      </label>
      {groups.map((group) => (
        <div key={group.module ?? "workspace"} className="flex flex-col gap-0.5 px-2 pb-2">
          <p className="px-2 text-[11px] tracking-wide text-muted-foreground uppercase">
            {group.label}
          </p>
          {group.items.map((item) => (
            <button
              key={`${item.kind}:${item.key}`}
              type="button"
              aria-pressed={pressed(item)}
              onClick={() => onSelect(item)}
              className={cn(
                "flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted",
                pressed(item) && "bg-muted",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  item.hasAccess ? "bg-primary" : "ring-1 ring-muted-foreground/50",
                )}
              />
              <span className="truncate">{item.label}</span>
              <span className="ml-auto shrink-0 text-[13px] text-muted-foreground">
                {item.summary}
              </span>
            </button>
          ))}
        </div>
      ))}
      {unavailable.map((operation) => (
        <p key={operation} className="px-4 pb-2 text-[13px] text-muted-foreground">
          {t("settings.permissions.fields.unavailable", { field: operation })}
        </p>
      ))}
    </nav>
  );
}
