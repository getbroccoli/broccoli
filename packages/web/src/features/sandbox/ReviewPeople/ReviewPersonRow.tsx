import { Check } from "@phosphor-icons/react";
import { CommandItem } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { ReviewPerson } from "../reviewApi";

type Props = {
  row: ReviewPerson;
  manager?: ReviewPerson;
  managerIsCurrent?: boolean;
  duplicated: boolean;
  ownerId?: string;
  current: boolean;
  selected: boolean;
  disabled: boolean;
  onPick: (person: ReviewPerson) => void;
};

/** One person in the switcher: their names, job and manager, with the role on the right. */
export function ReviewPersonRow({
  row,
  manager,
  managerIsCurrent,
  duplicated,
  ownerId,
  current,
  selected,
  disabled,
  onPick,
}: Props) {
  return (
    <CommandItem
      value={row.id}
      disabled={disabled}
      onSelect={() => {
        onPick(row);
      }}
    >
      <span
        aria-hidden
        className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium"
      >
        {row.name
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => [...part][0])
          .join("")
          .toUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <bdi className="block truncate">
          {row.name}
          {duplicated ? ` · ${row.id.slice(-6)}` : ""}
        </bdi>
        {(row.jobTitle || manager) && (
          <span className="block truncate text-xs text-muted-foreground">
            {row.jobTitle && <bdi>{row.jobTitle}</bdi>}
            {row.jobTitle && manager && " · "}
            {manager && (
              <>
                {t("sandbox.review.reportsTo")}{" "}
                <button
                  type="button"
                  className="underline underline-offset-2 disabled:no-underline"
                  disabled={disabled || managerIsCurrent}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onPick(manager);
                  }}
                >
                  <bdi>{manager.name}</bdi>
                </button>
              </>
            )}
          </span>
        )}
      </span>
      <span className="shrink-0 text-xs text-muted-foreground">{row.label}</span>
      {row.id === ownerId || row.sample ? (
        <span className="text-xs text-muted-foreground">
          {t(row.id === ownerId ? "sandbox.review.you" : "sandbox.review.sample")}
        </span>
      ) : null}
      {current ? <span className="text-xs">{t("sandbox.review.current")}</span> : null}
      {selected ? <Check size={16} aria-label={t("sandbox.review.selected")} /> : null}
    </CommandItem>
  );
}
