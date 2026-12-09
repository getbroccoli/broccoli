import { UsersThree } from "@phosphor-icons/react";
import { Button, TableState } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  onClear: () => void;
};

export function NoDepartmentEmployees({ onClear }: Props) {
  return (
    <TableState
      icon={UsersThree}
      title={t("people.empty.department.title")}
      action={
        <Button variant="outline" size="sm" onClick={onClear}>
          {t("people.filter.department.all")}
        </Button>
      }
    />
  );
}
