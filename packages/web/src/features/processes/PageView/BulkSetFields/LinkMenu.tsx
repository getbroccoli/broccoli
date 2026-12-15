import { useQuery } from "@apollo/client/react";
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
import { useState } from "react";

import { RecordPickerOptionsDocument } from "@/__generated__/graphql";
import { usePersonSearch } from "@/features/employees";
import { t } from "@/i18n";

import type { ListField } from "../listField";
import type { FormValue } from "../RecordFormField";

type Props = {
  field: ListField;
  disabled: boolean;
  onSet: (value: FormValue) => void;
};

/** A link field's menu: "No <field>", then the readable linked records matching the search. */
export function LinkMenu({ field, disabled, onSet }: Props) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(NONE);
  const { search, setSearch, typed, query } = usePersonSearch();
  const { data, previousData, loading, error } = useQuery(RecordPickerOptionsDocument, {
    variables: { recordType: field.to ?? "", titleContains: query || null },
    skip: !open || !field.to,
    // Picked linked records may already be in the cache from their title cells, so read beside it.
    fetchPolicy: "cache-and-network",
  });
  const records = (data ?? previousData)?.records.edges.map(({ node }) => node) ?? [];
  const settled = query === typed && !loading && Boolean(data);
  const options = [NONE, ...records.map(({ id }) => id)];
  const active = options.includes(highlighted) ? highlighted : (options[0] ?? NONE);
  const pick = (id: string | null) => {
    if (id !== null && !settled) return;
    setOpen(false);
    onSet(id);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setSearch("");
          setHighlighted(NONE);
        }
      }}
    >
      <PopoverTrigger
        disabled={disabled}
        render={<Button type="button" variant="outline" size="sm" />}
      >
        {t("processes.list.bulkSet.set", { field: field.label })}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 max-w-[calc(100vw-1rem)] p-0">
        <Command
          shouldFilter={false}
          label={field.label}
          value={active}
          onValueChange={setHighlighted}
        >
          <CommandInput
            value={search}
            onValueChange={setSearch}
            placeholder={t("processes.form.searchRecords")}
            aria-label={field.label}
            autoFocus
          />
          <CommandList>
            <CommandItem value={NONE} onSelect={() => pick(null)}>
              <span className="text-muted-foreground">
                {t("processes.list.bulkSet.none", { field: field.label.toLowerCase() })}
              </span>
            </CommandItem>
            {records.map((record) => (
              <CommandItem
                key={record.id}
                value={record.id}
                disabled={!settled}
                onSelect={() => pick(record.id)}
              >
                <span className="truncate">{record.title}</span>
              </CommandItem>
            ))}
            {error && (
              <p className="px-2 py-1.5 text-xs text-destructive" role="status">
                {t("processes.form.recordsFailed")}
              </p>
            )}
            {settled && records.length === 0 && (
              <p className="px-2 py-1.5 text-xs text-muted-foreground" role="status">
                {t("processes.form.noRecords")}
              </p>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** cmdk's value for the "No <field>" row; ids never take it. */
const NONE = "none";
