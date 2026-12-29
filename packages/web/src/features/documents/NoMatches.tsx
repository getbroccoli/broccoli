import { MagnifyingGlass } from "@phosphor-icons/react";
import { Button, TableState } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = { query: string; filtered: boolean; onClear: () => void };

/** Says a search or its filters found nothing, and clears them. */
export function NoMatches({ query, filtered, onClear }: Props) {
  return (
    <TableState
      icon={MagnifyingGlass}
      title={
        filtered ? t("documents.list.noFilterMatch") : t("documents.folders.noMatches", { query })
      }
      action={
        <Button variant="outline" size="sm" onClick={onClear}>
          {t(filtered ? "documents.list.clearFilters" : "documents.folders.clearSearch")}
        </Button>
      }
    />
  );
}
