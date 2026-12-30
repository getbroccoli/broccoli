import { Check } from "@phosphor-icons/react";
import { useQuery } from "@apollo/client/react";
import { useState } from "react";
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
  FieldError,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@getbroccoli/web-sdk/ui";

import { RecordListLinkedTitlesDocument } from "@/__generated__/graphql";
import { ColouredTitle } from "@/features/labels";
import { PickerButton } from "@/features/records";
import { t } from "@/i18n";

import { describedByOf } from "../describedByOf";
import { FieldLabel } from "../FieldLabel";
import { NO_RECORD_OPTION, recordOptionValueOf } from "../recordOptionValue";
import { RecordSearchNote } from "../RecordSearchNote";
import { useRecordSearch } from "../useRecordSearch";
import { AddRecordItem } from "./AddRecordItem";
import { newRecordTitle } from "./newRecordTitle";
import { recordPickerOptions } from "./recordPickerOptions";
import { useAddRecord } from "./useAddRecord";

type Props = {
  id: string;
  /** The field's label, which names the control for a screen reader. */
  label: string;
  /** The record type the field links to. */
  recordType: string;
  value: string | null;
  savedValue: string | null;
  /** The page action's refusal of this field's value, which it shows and which marks the field invalid. */
  error?: string;
  /** A line under the field's label saying what to put in it. */
  hint?: string;
  /** Whether a viewer who may create the linked type can add a missing record by its name. */
  createsMissing?: boolean;
  /** A viewer without the record's update right keeps its link and cannot change it. */
  disabled: boolean;
  onChange: (value: string | null) => void;
};

/** A record link: the picked record's title, picked from a search of the linked record type or added there. */
export function RecordPicker({
  id,
  label,
  recordType,
  value,
  savedValue,
  error,
  hint: ownHint,
  createsMissing = false,
  disabled,
  onChange,
}: Props) {
  const [open, setOpen] = useState(false);
  // The picked record's title, so the button shows it before the page reads the record again.
  const [picked, setPicked] = useState<{ id: string; title: string } | null>(null);
  const found = useRecordSearch(recordType, { active: open, openOnly: true });
  const { search, setSearch, settled } = found;
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [searchKey, setSearchKey] = useState(0);
  const typing = search !== "";
  const missing = useAddRecord(recordType, createsMissing && !disabled);
  const hint = ownHint ?? (missing.canAdd ? t("processes.form.addRecordHint") : undefined);
  const newTitle = missing.canAdd && settled ? newRecordTitle(search, found.records) : null;
  const ids = savedValue ? [savedValue] : [];
  if (value && value !== savedValue) ids.push(value);
  const linked = useQuery(RecordListLinkedTitlesDocument, {
    variables: { recordType, ids },
    skip: ids.length === 0,
  });
  const linkedRecord = (id: string | null) =>
    (linked.data ?? linked.previousData)?.recordsByIds.find((row) => row.id === id);
  const chosen = linkedRecord(value);
  const { records, active, title } = recordPickerOptions(found.records, {
    value,
    title: picked?.id === value ? picked.title : chosen?.title,
    saved: linkedRecord(savedValue),
    typing,
    highlighted,
    adds: newTitle !== null,
  });
  const shown = title ?? (value ? "" : t("processes.form.none"));
  const changeSearch = (input: string) => {
    const next = input.trimStart();
    // Clearing cmdk's search selects the first row (None). Reopen on the current link instead.
    if (value && typing && !next) setSearchKey((key) => key + 1);
    setSearch(next);
    setHighlighted(null);
    missing.reset();
  };
  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (next) setHighlighted(null);
    else setSearch("");
    missing.reset();
  };
  const pick = (record: { id: string; title: string } | null) => {
    if (!open || (record && !settled && record.id !== savedValue)) return;
    changeOpen(false);
    if (record?.id === value) return;
    setPicked(record);
    onChange(record?.id ?? null);
  };
  const addMissing = async (title: string) => {
    const record = await missing.add(title);
    if (!record) return;
    changeOpen(false);
    setPicked(record);
    onChange(record.id);
  };
  return (
    <div className="grid gap-1.5">
      <FieldLabel htmlFor={id} label={label} hint={hint} />
      <Popover open={open} onOpenChange={changeOpen}>
        <PopoverTrigger
          render={
            <PickerButton
              id={id}
              label={label}
              shown={<ColouredTitle colour={chosen?.colour}>{shown}</ColouredTitle>}
              shownLabel={shown}
              empty={!value}
              disabled={disabled}
              aria-invalid={error !== undefined}
              aria-describedby={describedByOf(id, hint, error)}
            />
          }
        />
        <PopoverContent align="start" className="w-72 p-0">
          <Command
            key={searchKey}
            shouldFilter={false}
            label={label}
            value={active}
            onValueChange={setHighlighted}
          >
            <CommandInput
              value={search}
              onValueChange={changeSearch}
              placeholder={t("processes.form.searchRecords")}
              autoFocus
            />
            <CommandList>
              {!typing && (
                <CommandItem value={NO_RECORD_OPTION} onSelect={() => pick(null)}>
                  <span className="text-muted-foreground">{t("processes.form.none")}</span>
                  {!value && <Check aria-hidden className="ml-auto size-3.5" />}
                </CommandItem>
              )}
              {records.map((record) => (
                <CommandItem
                  key={record.id}
                  // Skip cmdk's automatic move to None when the highlighted row disappears.
                  forceMount
                  value={recordOptionValueOf(record.id)}
                  onSelect={() => pick(record)}
                >
                  <span className="truncate">{record.title}</span>
                  {record.id === value && (
                    <Check aria-hidden className="ml-auto size-3.5 shrink-0" />
                  )}
                </CommandItem>
              ))}
              {(found.failed || (records.length === 0 && newTitle === null)) && (
                <RecordSearchNote {...found} />
              )}
              {newTitle !== null && (
                <AddRecordItem
                  title={newTitle}
                  adding={missing.adding}
                  refusal={missing.refusal}
                  onAdd={() => void addMissing(newTitle)}
                />
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
