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
      <span className="text-[12.5px] font-semibold text-foreground" aria-live="polite">
        {t("table.selected", { count: String(count) })}
      </span>
      <div className="flex flex-wrap items-center gap-1.5 empty:hidden">{actions}</div>
      <Button
        size="sm"
        variant="ghost"
        onClick={onClear}
        className="ml-auto text-muted-foreground hover:text-foreground"
      >
        {t("table.clearSelection")}
      </Button>
    </>
  );
}
