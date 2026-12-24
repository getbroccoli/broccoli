import { useQuery } from "@apollo/client/react";
import type { FilterLinkPickerProps } from "@getbroccoli/web-sdk/ui";
import { Checkbox, Input } from "@getbroccoli/web-sdk/ui";

import { RecordPickerOptionsDocument } from "@/__generated__/graphql";
import { usePersonSearch } from "@/features/employees";
import { t } from "@/i18n";

type Props = FilterLinkPickerProps;

/** A link field's chips: searches the linked record type, as its field editor does, and checks any. */
export function LinkFilterPicker({ field, ids, onChange }: Props) {
  const { search, setSearch, typed, query } = usePersonSearch();
  const { data, previousData, loading, error } = useQuery(RecordPickerOptionsDocument, {
    variables: { recordType: field.to ?? "", titleContains: query || null },
    skip: !field.to,
    // A pick's titles are what the chip shows, so it reads them beside what the search found.
    fetchPolicy: "cache-and-network",
  });
  const records = (data ?? previousData)?.records.edges.map(({ node }) => node) ?? [];
  // The rows on screen answer the previous search until this one settles, so they pick nothing.
  const settled = query === typed && !loading && Boolean(data);
  const toggle = (id: string, checked: boolean) => {
    if (!settled) return;
    onChange(checked ? [...ids, id] : ids.filter((each) => each !== id));
  };
  return (
    <div className="flex flex-col gap-2">
      <Input
        value={search}
        placeholder={t("processes.form.searchRecords")}
        aria-label={field.label}
        autoFocus
        onChange={({ currentTarget }) => setSearch(currentTarget.value)}
      />
      <div className="max-h-60 overflow-y-auto">
        {records.map((record) => {
          const checked = ids.includes(record.id);
          return (
            <label
              key={record.id}
              className="flex cursor-pointer items-center gap-2 rounded-md p-1.5 hover:bg-muted"
            >
              <Checkbox
                checked={checked}
                disabled={!settled || (ids.length >= MAX_IDS && !checked)}
                onCheckedChange={(next) => toggle(record.id, next)}
              />
              <span className="truncate">{record.title}</span>
            </label>
          );
        })}
        {error && (
          <p className="px-2 py-1.5 text-xs text-destructive">
            {t("processes.form.recordsFailed")}
          </p>
        )}
        {settled && records.length === 0 && (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">
            {t("processes.form.noRecords")}
          </p>
        )}
      </div>
    </div>
  );
}

/** The most values one condition takes, as the record port's filter does. */
const MAX_IDS = 100;
