import { Check } from "@phosphor-icons/react";
import { cn, Popover, PopoverContent, PopoverTrigger } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

/** One read-only cell: whether a profile grants it, whether a wider row covers it, and the profiles it comes through. */
export type ReadOnlyCell = {
  granted: boolean;
  covered: boolean;
  via: readonly string[];
};

type Props = { cell: ReadOnlyCell | undefined; label: string };

/** A read-only tick with the profiles behind it: grey when a wider row covers it, and a tap or hover names them. */
export function ReadOnlyTick({ cell, label }: Props) {
  if (!cell || (!cell.granted && !cell.covered)) return null;
  const via = t("settings.permissions.test.via", { profiles: cell.via.join(", ") });
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            title={via}
            aria-label={`${label}, ${via}`}
            className="mx-auto grid size-6 place-items-center rounded outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        }
      >
        <Check
          aria-hidden
          weight="bold"
          className={cn("size-4", cell.granted ? "text-foreground" : "text-muted-foreground/50")}
        />
      </PopoverTrigger>
      <PopoverContent className="w-auto px-2 py-1 text-xs">{via}</PopoverContent>
    </Popover>
  );
}
