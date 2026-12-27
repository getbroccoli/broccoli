import type { FilterLinkPickerProps } from "@getbroccoli/web-sdk/ui";
import { Checkbox, Input } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { RecordSearchNote } from "../RecordSearchNote";
import { useRecordSearch } from "../useRecordSearch";

type Props = FilterLinkPickerProps;

/** A link field's chips: searches the linked record type, as its field editor does, and checks any. */
export function LinkFilterPicker({ field, ids, onChange }: Props) {
  const found = useRecordSearch(field.to);
  const { search, setSearch, records, settled } = found;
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
        <RecordSearchNote {...found} />
      </div>
    </div>
  );
}

/** The most values one condition takes, as the record port's filter does. */
const MAX_IDS = 100;
