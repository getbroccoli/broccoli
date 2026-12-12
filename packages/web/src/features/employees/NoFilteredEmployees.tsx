import { UserCircle } from "@phosphor-icons/react";
import { Button, TableState } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

export function NoFilteredEmployees({ onClear }: { onClear: () => void }) {
  return (
    <TableState
      icon={UserCircle}
      title={t("people.empty.filters.title")}
      action={
        <Button variant="outline" size="sm" onClick={onClear}>
          {t("filters.clear")}
        </Button>
      }
    />
  );
}
