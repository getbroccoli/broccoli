import { Receipt } from "@phosphor-icons/react";
import { Button, TableState } from "@getbroccoli/web-sdk/ui";

import { t } from "../i18n";
import { claimsAreFiltered, type ManagementSearch } from "../managementSearch";

type Props = {
  search: ManagementSearch;
  idle: string;
  onClear: () => void;
};

/** What the claims table says when it has no rows: the view is empty, or the filters hid every claim. */
export function ClaimEmpty({ search, idle, onClear }: Props) {
  if (!claimsAreFiltered(search)) return <TableState icon={Receipt} title={idle} />;
  return (
    <TableState
      icon={Receipt}
      title={t("management.emptyFiltered")}
      action={
        <Button variant="outline" size="sm" onClick={onClear}>
          {t("management.clear")}
        </Button>
      }
    />
  );
}
