import { X } from "@phosphor-icons/react";
import { useCache } from "@getbroccoli/web-sdk/data";
import { Button, type FilterPersonPickerProps } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { cachedEmployeeName } from "./cache";
import { EmployeeSearch } from "./EmployeePicker";

/** A person filter can pick several employees with the same search as the employee picker. */
export function EmployeeFilterPeople({ field, ids, onChange }: FilterPersonPickerProps) {
  const cache = useCache();
  return (
    <div className="space-y-2">
      {ids.length > 0 && (
        <ul className="max-h-28 overflow-y-auto">
          {ids.map((id) => {
            const name = cachedEmployeeName(cache, id) ?? t("filters.unavailable");
            return (
              <li key={id} className="flex items-center justify-between gap-2 pl-2 text-sm">
                {name}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("filters.removePerson", { name })}
                  onClick={() => onChange(ids.filter((item) => item !== id))}
                >
                  <X aria-hidden />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {ids.length < 100 && (
        <EmployeeSearch
          label={field.label}
          excludedIds={ids}
          selectedId={ids[0] ?? ""}
          noneLabel={t("filters.clear")}
          onPick={(person) => onChange(person ? [...ids, person.id] : [])}
        />
      )}
    </div>
  );
}
