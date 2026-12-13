import type { ReactNode } from "react";

import { Button } from "../button";
import { t } from "../../copy";

type Props = {
  count: number;
  /** The actions on the selected rows, such as an Invite button. */
  actions: ReactNode;
  onClear: () => void;
};

/** Replaces a table's toolbar while rows are selected: how many, what to do with them, and Clear at the right. */
export function BulkBar({ count, actions, onClear }: Props) {
  return (
    <>
      <span className="order-1 text-[12.5px] font-semibold text-foreground" aria-live="polite">
        {t("table.selected", { count: String(count) })}
      </span>
      {/* On a phone the actions take a line of their own, so Clear stays beside the count. */}
      <div className="order-3 flex basis-full flex-wrap items-center gap-1.5 empty:hidden sm:order-2 sm:basis-auto">
        {actions}
      </div>
      <Button
        size="sm"
        variant="ghost"
        onClick={onClear}
        className="order-2 ml-auto text-muted-foreground hover:text-foreground sm:order-3"
      >
        {t("table.clearSelection")}
      </Button>
    </>
  );
}
