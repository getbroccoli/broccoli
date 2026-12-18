import { useState } from "react";
import { X } from "@phosphor-icons/react";
import { useQuery } from "@getbroccoli/web-sdk/data";
import { Button, Input, type FilterPersonPickerProps } from "@getbroccoli/web-sdk/ui";

import { FilterEmployeesDocument, PayPeopleDocument } from "../__generated__/graphql";
import { t } from "../i18n";

/** Picks the people a claim filter keeps, searching by name. */
export function ClaimEmployeePicker({ ids, onChange }: FilterPersonPickerProps) {
  const [text, setText] = useState("");
  const search = text.trim();
  const chosen = useQuery(PayPeopleDocument, {
    variables: { ids: [...ids] },
    skip: ids.length === 0,
  });
  const found = useQuery(FilterEmployeesDocument, {
    variables: { search },
    skip: search.length < 1,
  });
  const names = new Map(
    (chosen.data?.employeesByIds ?? []).map((person) => [
      person.id,
      `${person.firstName} ${person.lastName}`,
    ]),
  );
  const matches = found.data?.employees.edges.map(({ node }) => node) ?? [];
  return (
    <div className="space-y-2">
      {ids.length > 0 && (
        <ul>
          {ids.map((id) => {
            const name = names.get(id) ?? t("filters.unavailable");
            return (
              <li key={id} className="flex items-center justify-between gap-2 pl-2 text-sm">
                {name}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("management.filter.removePerson", { name })}
                  onClick={() => onChange(ids.filter((item) => item !== id))}
                >
                  <X aria-hidden />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <Input
        value={text}
        placeholder={t("management.filter.person")}
        aria-label={t("management.filter.person")}
        onChange={(event) => setText(event.target.value)}
      />
      {search.length > 0 && (
        <ul className="max-h-40 overflow-y-auto">
          {matches
            .filter((person) => !ids.includes(person.id))
            .map((person) => (
              <li key={person.id}>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start"
                  onClick={() => onChange([...ids, person.id])}
                >
                  {person.firstName} {person.lastName}
                </Button>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
