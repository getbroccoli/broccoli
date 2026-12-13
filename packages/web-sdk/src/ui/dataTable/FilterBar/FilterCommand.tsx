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
import { type FilterChip, type FilterField, newChip } from "../filterChips";
import { FilterPillButton } from "./FilterPillButton";
import type { FilterBarSearch, FilterBarText, FilterBarViews } from "./FilterBar";

type Props = {
  fields: readonly FilterField[];
  text: FilterBarText;
  /** Whether field filters can be added; search and views stay offered. */
  canAdd: boolean;
  onAdd: (chip: FilterChip) => void;
  search?: FilterBarSearch;
  views?: FilterBarViews;
};

/** The pill "Filter…" field: finds typed text, adds field filters and opens saved views. */
export function FilterCommand({ fields, text, canAdd, onAdd, search: find, views }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const term = search.trim().toLocaleLowerCase();
  const matches = (label: string) => label.toLocaleLowerCase().includes(term);
  const close = () => {
    setOpen(false);
    setSearch("");
  };
  const select = (chip: FilterChip) => {
    onAdd(chip);
    close();
  };
  const offered = canAdd ? fields : [];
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
      <PopoverContent align="start" className="w-80 max-w-[90vw] p-0">
        <Command shouldFilter={false}>
          <CommandInput
            value={search}
            onValueChange={setSearch}
            placeholder={text.search}
            aria-label={text.search}
          />
          <CommandList>
            <CommandEmpty>{text.noMatches}</CommandEmpty>
            {find && term && (
              <CommandGroup heading={text.search}>
                <CommandItem
                  value="find"
                  onSelect={() => {
                    find.onFind(search.trim());
                    close();
                  }}
                >
                  <MagnifyingGlass aria-hidden />
                  {find.label(search.trim())}
                </CommandItem>
              </CommandGroup>
            )}
            <CommandGroup heading={text.properties}>
              {offered
                .filter(({ label }) => matches(label))
                .map((field) => (
                  <CommandItem
                    key={field.name}
                    value={`field:${field.name}`}
                    onSelect={() => select(newChip(field))}
                  >
                    {field.label}
                  </CommandItem>
                ))}
            </CommandGroup>
            {term && (
              <CommandGroup heading={text.values}>
                {offered.flatMap((field) =>
                  (field.kind === "choice" || field.kind === "labels" ? (field.options ?? []) : [])
                    .filter(({ label }) => matches(label))
                    .map((option) => (
                      <CommandItem
                        key={`${field.name}:${option.id}`}
                        value={`value:${field.name}:${option.id}`}
                        onSelect={() => select({ ...newChip(field), value: [option.id] })}
                      >
                        <span className="text-muted-foreground">{field.label}</span>
                        <span className={option.className}>{option.label}</span>
                      </CommandItem>
                    )),
                )}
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
