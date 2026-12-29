import {
  Button,
  Command,
  CommandInput,
  CommandItem,
  CommandList,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@getbroccoli/web-sdk/ui";
import { type KeyboardEvent, useRef, useState } from "react";

import { t } from "@/i18n";

import type { ListField } from "../../listField";
import { activeLinkOptionOf, linkMenuOptionsOf } from "../linkMenuOptions";
import type { FormValue } from "../../RecordFormField";
import { NO_RECORD_OPTION } from "../../recordOptionValue";
import { RecordSearchNote } from "../../RecordSearchNote";
import { useRecordSearch } from "../../useRecordSearch";

type Props = {
  field: ListField;
  disabled: boolean;
  onSet: (value: FormValue) => void;
};

/** A link field's menu: "No <field>", then the readable linked records matching the search. */
export function LinkMenu({ field, disabled, onSet }: Props) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const userNavigated = useRef(false);
  const found = useRecordSearch(field.to, { active: open, openOnly: true });
  const { search, setSearch, records, settled } = found;
  const typing = search.trim() !== "";
  const options = linkMenuOptionsOf(records, field.required);
  const active = activeLinkOptionOf(options, highlighted, typing);
  const activeOption = options.find(({ value }) => value === active);
  const clearOption = options.find(({ recordId }) => recordId === null);
  const recordOptions = options.flatMap((option) => {
    if (option.recordId === null) return [];
    const record = records.find(({ id }) => id === option.recordId);
    return record ? [{ ...option, title: record.title }] : [];
  });
  const pick = (id: string | null) => {
    if (!open || (id !== null && !settled)) return;
    setOpen(false);
    onSet(id);
  };
  const onKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing || event.key === "Process") return;
    if (["ArrowDown", "ArrowUp", "Home", "End", "PageDown", "PageUp"].includes(event.key)) {
      userNavigated.current = true;
      return;
    }
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    if ((typing && !settled) || !activeOption) return;
    if (activeOption.recordId !== null && !settled) return;
    pick(activeOption.recordId);
  };
  const highlight = (next: string) => {
    if (typing && next === NO_RECORD_OPTION && !userNavigated.current) return;
    setHighlighted(next);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setSearch("");
          setHighlighted(null);
          userNavigated.current = false;
        }
      }}
    >
      <PopoverTrigger
        disabled={disabled}
        render={<Button type="button" variant="outline" size="sm" />}
      >
        {t("processes.list.bulkSet.set", { field: field.label })}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-72 max-w-[calc(100vw-1rem)] p-0"
        onKeyDownCapture={onKeyDownCapture}
      >
        <Command shouldFilter={false} label={field.label} value={active} onValueChange={highlight}>
          <CommandInput
            value={search}
            onValueChange={(next) => {
              setSearch(next);
              setHighlighted(null);
              userNavigated.current = false;
            }}
            placeholder={t("processes.form.searchRecords")}
            aria-label={field.label}
            autoFocus
          />
          <CommandList>
            {clearOption && (
              <CommandItem value={clearOption.value} onSelect={() => pick(null)}>
                <span className="text-muted-foreground">
                  {t("processes.list.bulkSet.none", { field: field.label.toLowerCase() })}
                </span>
              </CommandItem>
            )}
            {recordOptions.map((option) => (
              <CommandItem
                key={option.value}
                value={option.value}
                disabled={!settled}
                onSelect={() => pick(option.recordId)}
              >
                <span className="truncate">{option.title}</span>
              </CommandItem>
            ))}
            <RecordSearchNote {...found} />
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
