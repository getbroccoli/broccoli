import { CaretDown, Check } from "@phosphor-icons/react";
import { useState } from "react";

import {
  Button,
  Command,
  CommandInput,
  CommandItem,
  CommandList,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../ui";
import { t } from "../copy";
import { matchingOptions } from "./matchingOptions";

type Props = {
  /** What is picked, such as "Country". */
  label: string;
  /** The choice as the closed picker shows it. */
  text: string;
  /** The id of the option picked, which the open list starts at and ticks; null while none is. */
  selected: string | null;
  /** `unavailable` says why an option can't be picked. */
  options: readonly { id: string; name: string; unavailable?: string }[];
  /** What the list says when no option matches. */
  noOptions: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (id: string) => void;
  disabled?: boolean;
};

/** A button that opens a list to search and pick one option from. */
export function SearchablePicker({
  label,
  text,
  selected,
  options,
  noOptions,
  open,
  onOpenChange,
  onPick,
  disabled,
}: Props) {
  const [search, setSearch] = useState("");
  const shown = matchingOptions(options, search);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setSearch("");
        onOpenChange(next);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            aria-label={`${label}: ${text}`}
            disabled={disabled}
            className="min-w-0 flex-1 basis-40 justify-between font-normal"
          />
        }
      >
        <span className="truncate">{text}</span>
        <CaretDown aria-hidden className="shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="start">
        <Command label={label} shouldFilter={false} defaultValue={selected ?? undefined}>
          <CommandInput placeholder={label} value={search} onValueChange={setSearch} autoFocus />
          <CommandList>
            {shown.map(({ id, name, unavailable }) => (
              <CommandItem
                key={id}
                value={id}
                disabled={unavailable !== undefined}
                onSelect={() => {
                  setSearch("");
                  onPick(id);
                }}
              >
                <span className="flex-1">{name}</span>
                {id === selected && (
                  <Check
                    role="img"
                    aria-label={t("holidays.picker.selected")}
                    className="shrink-0"
                  />
                )}
                {unavailable && <span className="text-muted-foreground">{unavailable}</span>}
              </CommandItem>
            ))}
            {shown.length === 0 && (
              <p className="px-2 py-1.5 text-sm text-muted-foreground">{noOptions}</p>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
