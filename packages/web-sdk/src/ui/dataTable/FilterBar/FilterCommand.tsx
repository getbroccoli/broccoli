import { MagnifyingGlass } from "@phosphor-icons/react";
import { useState } from "react";

import { Button } from "../../button";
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
import type { FilterBarText } from "./FilterBar";

type Props = {
  fields: readonly FilterField[];
  text: FilterBarText;
  disabled: boolean;
  onAdd: (chip: FilterChip) => void;
};

export function FilterCommand({ fields, text, disabled, onAdd }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const term = search.trim().toLocaleLowerCase();
  const matches = (label: string) => label.toLocaleLowerCase().includes(term);
  const select = (chip: FilterChip) => {
    onAdd(chip);
    setOpen(false);
    setSearch("");
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            disabled={disabled}
            className="w-44 justify-start gap-2 font-normal text-muted-foreground"
          >
            <MagnifyingGlass aria-hidden />
            {text.filter}
          </Button>
        }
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
            <CommandGroup heading={text.properties}>
              {fields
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
                {fields.flatMap((field) =>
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
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
