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

import { RecordPickerOptionsDocument } from "@/__generated__/graphql";
import { usePersonSearch } from "@/features/employees";
import { PickerButton } from "@/features/records";
import { t } from "@/i18n";

import { LinkedTitle } from "../LinkedTitle";
import { describedByOf } from "../describedByOf";
import { FieldLabel } from "../FieldLabel";
import { NO_RECORD_OPTION, recordOptionValueOf } from "../recordOptionValue";

type Props = {
  id: string;
  /** The field's label, which names the control for a screen reader. */
  label: string;
  /** The record type the field links to. */
  recordType: string;
  value: string | null;
  /** The page action's refusal of this field's value, which it shows and which marks the field invalid. */
  error?: string;
  /** A line under the field's label saying what to put in it. */
  hint?: string;
  /** A viewer without the record's update right keeps its link and cannot change it. */
  disabled: boolean;
  onChange: (value: string | null) => void;
};

/** A record link: the picked record's title, picked from a search of the linked record type. */
export function RecordPicker({
  id,
  label,
  recordType,
  value,
  error,
  hint,
  disabled,
  onChange,
}: Props) {
  const [open, setOpen] = useState(false);
  // The picked record's title, so the button shows it before the page reads the record again.
  const [picked, setPicked] = useState<{ id: string; title: string } | null>(null);
  const { search, setSearch, typed, query } = usePersonSearch();
  const {
    data,
    previousData,
    loading,
    error: searchFailed,
  } = useQuery(RecordPickerOptionsDocument, {
    variables: { recordType, titleContains: query || null },
    skip: !open,
    // Records of any type list here as rows, which a nudge cannot place.
    fetchPolicy: "cache-and-network",
  });
  const records = (data ?? previousData)?.records.edges.map(({ node }) => node) ?? [];
  const settled = query === typed && !loading && Boolean(data);
  const [highlighted, setHighlighted] = useState(
    value ? recordOptionValueOf(value) : NO_RECORD_OPTION,
  );
  const typing = search.trim() !== "";
  const options = [
    ...(typing ? [] : [NO_RECORD_OPTION]),
    ...records.map((each) => recordOptionValueOf(each.id)),
  ];
  // New results replace the list, so the highlight falls back to its first row.
  const active = options.includes(highlighted) ? highlighted : (options[0] ?? "");
  const pickedTitle = picked?.id === value ? picked.title : null;
  const pick = (record: { id: string; title: string } | null) => {
    if (!settled) return;
    setPicked(record);
    onChange(record?.id ?? null);
    setOpen(false);
  };
  return (
    <div className="grid gap-1.5">
      <FieldLabel htmlFor={id} label={label} hint={hint} />
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          // A new search starts empty, as a people search does each time it opens.
          if (!next) setSearch("");
        }}
      >
        <PopoverTrigger
          render={
            <PickerButton
              id={id}
              label={label}
              shown={
                pickedTitle ??
                (value ? (
                  <LinkedTitle recordType={recordType} ids={[value]} id={value} />
                ) : (
                  t("processes.form.none")
                ))
              }
              shownLabel={pickedTitle ?? undefined}
              empty={!value}
              disabled={disabled}
              aria-invalid={error !== undefined}
              aria-describedby={describedByOf(id, hint, error)}
            />
          }
        />
        <PopoverContent align="start" className="w-72 p-0">
          <Command shouldFilter={false} label={label} value={active} onValueChange={setHighlighted}>
            <CommandInput
              value={search}
              onValueChange={setSearch}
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
                  value={recordOptionValueOf(record.id)}
                  onSelect={() => pick(record)}
                >
                  <span className="truncate">{record.title}</span>
                  {record.id === value && (
                    <Check aria-hidden className="ml-auto size-3.5 shrink-0" />
                  )}
                </CommandItem>
              ))}
              {searchFailed && (
                <p className="px-2 py-1.5 text-xs text-destructive">
                  {t("processes.form.recordsFailed")}
                </p>
              )}
              {settled && records.length === 0 && (
                <p className="px-2 py-1.5 text-xs text-muted-foreground">
                  {t("processes.form.noRecords")}
                </p>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
