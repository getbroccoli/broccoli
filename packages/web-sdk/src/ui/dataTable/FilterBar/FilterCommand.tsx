import { MagnifyingGlass } from "@phosphor-icons/react";
import { useState } from "react";

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "../../command";
import { Popover, PopoverContent, PopoverTrigger } from "../../popover";
import type { FilterField } from "../../../filters";
import { FILTER_MENU_EDGE } from "./filterMenuEdge";
import { FilterPillButton } from "./FilterPillButton";
import type { FilterBarSearch, FilterBarText, FilterBarViews } from "./FilterBar";

type Props = {
  fields: readonly FilterField[];
  text: FilterBarText;
  /** Whether field filters can be added; search and views stay offered. */
  canAdd: boolean;
  onAddField: (field: FilterField) => void;
  onAddValue: (field: FilterField, value: string) => void;
  search?: FilterBarSearch;
  views?: FilterBarViews;
};

/** The pill "Filter…" field: finds typed text, adds field filters and opens saved views. */
export function FilterCommand({
  fields,
  text,
  canAdd,
  onAddField,
  onAddValue,
  search: find,
  views,
}: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const term = search.trim().toLocaleLowerCase();
  const matches = (label: string) => label.toLocaleLowerCase().includes(term);
  const close = () => {
    setOpen(false);
    setSearch("");
  };
  const offered = canAdd ? fields : [];
  const shownFields = offered.filter(({ label }) => matches(label));
  const shownValues = term
    ? offered.flatMap((field) =>
        (field.kind === "choice" || field.kind === "labels" ? (field.options ?? []) : [])
          .filter(({ label }) => matches(label))
          .map((option) => ({ field, option })),
      )
    : [];
  const shownViews = views?.views.filter(({ name }) => matches(name)) ?? [];
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <PopoverTrigger
        render={<FilterPillButton label={text.filter} disabled={!canAdd && !find && !views} />}
      />
      <PopoverContent
        align="start"
        collisionPadding={FILTER_MENU_EDGE}
        className="w-[calc(100vw-3.25rem)] max-w-none p-0 sm:w-80 sm:max-w-[90vw]"
      >
        <Command shouldFilter={false}>
          <CommandInput
            value={search}
            onValueChange={setSearch}
            placeholder={find?.placeholder ?? text.search}
            aria-label={find?.placeholder ?? text.search}
          />
          <CommandList className="wrap-anywhere">
            <CommandEmpty>{text.noMatches}</CommandEmpty>
            {find && term && (
              <CommandGroup>
                <CommandItem
                  value="find"
                  onSelect={() => {
                    const text = search.trim();
                    if (find.accepts && !find.accepts(text)) return;
                    find.onFind(text);
                    close();
                  }}
                >
                  <MagnifyingGlass aria-hidden />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{find.label(search.trim())}</span>
                    {find.description && (
                      <span className="truncate text-xs text-muted-foreground">
                        {find.description}
                      </span>
                    )}
                  </span>
                  {find.description && (
                    <kbd
                      aria-hidden
                      className="ml-auto shrink-0 rounded border border-border bg-muted/40 px-1 text-[11px] text-muted-foreground"
                    >
                      ↵
                    </kbd>
                  )}
                </CommandItem>
              </CommandGroup>
            )}
            {shownFields.length > 0 && (
              <CommandGroup heading={text.properties}>
                {shownFields.map((field) => (
                  <CommandItem
                    key={field.name}
                    value={`field:${field.name}`}
                    onSelect={() => {
                      onAddField(field);
                      close();
                    }}
                  >
                    {field.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {shownValues.length > 0 && (
              <CommandGroup heading={text.values}>
                {shownValues.map(({ field, option }) => (
                  <CommandItem
                    key={`${field.name}:${option.id}`}
                    value={`value:${field.name}:${option.id}`}
                    onSelect={() => {
                      onAddValue(field, option.id);
                      close();
                    }}
                  >
                    <span className="max-w-40 shrink-0 text-muted-foreground">{field.label}</span>
                    <span className={option.className}>{option.label}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {shownViews.length > 0 && (
              <CommandGroup heading={views!.heading}>
                {shownViews.map(({ slug, name }) => (
                  <CommandItem
                    key={slug}
                    value={`view:${slug}`}
                    onSelect={() => {
                      views!.onChange(slug);
                      close();
                    }}
                  >
                    {name}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
