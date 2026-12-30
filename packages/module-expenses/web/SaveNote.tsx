import { Button, cn } from "@getbroccoli/web-sdk/ui";

import type { AutosaveStatus } from "./autosave";
import { t } from "./i18n";

type Props = {
  save: {
    status: AutosaveStatus;
    /** Why the last save was refused. */
    reason?: string;
    retry: () => void;
    undo: () => void;
  };
};

/** Whether a page's changes are saved, under its title and in sight as the page scrolls. Keeps its line while silent, so nothing moves. */
export function SaveNote({ save: { status, reason, retry, undo } }: Props) {
  const stuck = status === "refused" || status === "incomplete";
  return (
    <div
      className={cn(
        "flex min-h-10 flex-wrap items-center gap-x-3 py-2 text-sm",
        status !== "idle" && "sticky top-0 z-20 -mx-1 bg-card px-1",
      )}
    >
      <p role="status" className={stuck ? "text-destructive" : "text-muted-foreground"}>
        {noteText(status, reason)}
      </p>
      {status === "refused" && (
        <Button type="button" variant="link" size="xs" className="px-0" onClick={retry}>
          {t("expenses.retry")}
        </Button>
      )}
      {stuck && (
        <Button type="button" variant="link" size="xs" className="px-0" onClick={undo}>
          {t("expensePage.undo")}
        </Button>
      )}
    </div>
  );
}

function noteText(status: AutosaveStatus, reason = ""): string | null {
  switch (status) {
    case "idle":
      return null;
    case "unsaved":
      return t("expensePage.unsaved");
    case "saving":
      return t("expensePage.saving");
    case "saved":
      return t("expensePage.saved");
    case "incomplete":
      return t("expensePage.incomplete");
    case "refused":
      return t("expensePage.refused", { reason });
  }
}
