import { useQuery } from "@apollo/client/react";
import type { RecordListFilter } from "@getbroccoli/web-sdk/pages";
import { companyToday } from "@getbroccoli/web-sdk/terms";
import { X } from "@phosphor-icons/react";

import { RecordListPeopleDocument } from "@/__generated__/graphql";
import { personName } from "@/features/employees";
import { t } from "@/i18n";

import { type ListField, textValueOf } from "./listField";

type Props = {
  filters: readonly RecordListFilter[];
  fields: readonly ListField[];
  onRemove: (at: number) => void;
};

/** The active viewer filters, each with a button to remove just that condition. */
export function ListFilterChips({ filters, fields, onRemove }: Props) {
  const ids = [
    ...new Set(
      filters.flatMap(({ field, equals }) =>
        typeof equals === "string" &&
        fields.some(({ name, kind }) => name === field && (kind === "PERSON" || kind === "PEOPLE"))
          ? [equals]
          : [],
      ),
    ),
  ];
  const people = useQuery(RecordListPeopleDocument, { variables: { ids }, skip: ids.length === 0 });
  const today = companyToday();
  return filters.map((condition, index) => {
    const field = fields.find(({ name }) => name === condition.field);
    if (!field) return null;
    const person = people.data?.employeesByIds.find(({ id }) => id === condition.equals);
    const value = person ? personName(person) : filterValueText(condition, field, today);
    return (
      <span
        key={`${JSON.stringify(condition)}-${index}`}
        className="inline-flex max-w-full items-center rounded-md border bg-muted/40 text-xs"
      >
        <span className="truncate px-2 py-1">
          {t("processes.list.filterChip", { field: field.label, value })}
        </span>
        <button
          type="button"
          className="shrink-0 rounded-r-md border-l p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label={t("processes.list.removeFilter", { field: field.label })}
          onClick={() => onRemove(index)}
        >
          <X size={12} aria-hidden />
        </button>
      </span>
    );
  });
}

function filterValueText(condition: RecordListFilter, field: ListField, today: string): string {
  const text = (value: unknown) => textValueOf(field, String(value), today);
  if (condition.isMe) return t("processes.list.me");
  if (condition.in) return condition.in.map(text).join(", ");
  if (condition.from !== undefined && condition.to !== undefined) {
    return t("processes.list.range", { from: text(condition.from), to: text(condition.to) });
  }
  if (condition.from !== undefined)
    return t("processes.list.rangeFrom", { value: text(condition.from) });
  if (condition.to !== undefined) return t("processes.list.rangeTo", { value: text(condition.to) });
  if (field.kind === "PERSON" || field.kind === "PEOPLE") return t("processes.form.nameUnknown");
  return condition.contains ?? text(condition.equals);
}
