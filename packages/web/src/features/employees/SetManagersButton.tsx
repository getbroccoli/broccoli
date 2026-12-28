import { useState } from "react";
import { toast } from "sonner";
import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@getbroccoli/web-sdk/ui";

import { SetManagersDocument, type SetManagersMutation } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { addEmployeeHistoryLines, forgetEmployeeLists } from "./cache";
import { EmployeeSearch } from "./EmployeePicker";
import { type PersonOption, personName } from "./PersonSearch";

type Props = {
  employeeIds: string[];
  /** Called once the managers are set, to clear the selection. */
  onSet: () => void;
};

/** The bulk bar's Set manager: picks one person, or none, as the manager of everyone selected. */
export function SetManagersButton({ employeeIds, onSet }: Props) {
  const [open, setOpen] = useState(false);
  const [setManagers, { loading }] = usePayloadMutation(SetManagersDocument, {
    // A new manager can move people out of a list filtered by manager, so lists are read again.
    update: (cache, { data }) => {
      addEmployeeHistoryLines(cache, data?.employees.setManagers.historyLines ?? []);
      forgetEmployeeLists(cache);
    },
  });

  const pick = (manager: PersonOption | null) => {
    setOpen(false);
    // The server skips the manager among the people.
    const count = employeeIds.filter((id) => id !== manager?.id).length;
    const people =
      count === 1 ? t("people.bulk.countOne") : t("people.bulk.count", { count: String(count) });
    setManagers({ variables: { input: { employeeIds, managerId: manager?.id ?? null } } }).then(
      () => {
        onSet();
        toast(
          manager
            ? t("people.bulk.managerSet", { name: personName(manager), people })
            : t("people.bulk.managerCleared", { people }),
        );
      },
      (failure: unknown) => toast.error(errorMessage(failure)),
    );
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button size="sm" variant="outline" disabled={loading} />}>
        {t("people.bulk.setManager")}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-0">
        <EmployeeSearch label={t("people.bulk.setManager")} onPick={pick} />
      </PopoverContent>
    </Popover>
  );
}

type SetManagersError = SetManagersMutation["employees"]["setManagers"]["error"];

/** The refusals the person can act on: they picked someone below the selected people, or who has left. */
function errorMessage(failure: unknown): string {
  const refused =
    failure instanceof PayloadFailure ? (failure.payloadError as SetManagersError) : null;
  const field = refused?.__typename === "InvalidInputError" ? refused.fields[0] : undefined;
  if (field?.code === "loop") return t("people.bulk.managerLoop");
  return (field?.code === "left" && field.message) || t("people.bulk.managerFailed");
}
