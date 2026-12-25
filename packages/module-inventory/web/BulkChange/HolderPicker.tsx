import { useDeferredValue, useState } from "react";
import { CaretDown } from "@phosphor-icons/react";
import { useQuery } from "@getbroccoli/web-sdk/data";
import { PersonLine, useViewer } from "@getbroccoli/web-sdk/people";
import {
  Button,
  cn,
  Command,
  CommandInput,
  CommandItem,
  CommandList,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@getbroccoli/web-sdk/ui";

import { BulkChangePeopleDocument } from "../__generated__/graphql";
import { t } from "../i18n";

import type { ChangeValues } from "./changeValues";

type Props = {
  id: string;
  "aria-describedby": string | undefined;
  holder: ChangeValues["holder"];
  onPick: (holder: NonNullable<ChangeValues["holder"]>) => void;
};

/** Picks who gets the assets, by name; never the viewer, who can't hand to themselves. */
export function HolderPicker({ id, "aria-describedby": describedBy, holder, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [highlighted, setHighlighted] = useState("");
  const search = useDeferredValue(text.trim());
  const viewer = useViewer();
  const { data, previousData, loading } = useQuery(BulkChangePeopleDocument, {
    variables: { search: search || null },
    skip: !open,
  });
  const found = (data ?? previousData)?.employees.edges.map(({ node }) => node) ?? [];
  const people = found.filter((person) => person.id !== viewer.employee?.id);
  // The first match, unless another was highlighted, so Enter picks it once a search has answered.
  const active = people.some(({ id: personId }) => personId === highlighted)
    ? highlighted
    : (people[0]?.id ?? "");
  const name = holder && `${holder.firstName} ${holder.lastName}`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="outline"
            aria-label={name ? `${t("bulk.holder")}: ${name}` : t("bulk.holder")}
            aria-describedby={describedBy}
            className={cn("h-9 justify-between font-normal", !holder && "text-muted-foreground")}
          />
        }
      >
        {holder ? <PersonLine person={holder} /> : t("bulk.holder.pick")}
        <CaretDown aria-hidden className="text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent className="w-(--anchor-width) p-0" align="start">
        <Command
          label={t("bulk.holder")}
          shouldFilter={false}
          value={active}
          onValueChange={setHighlighted}
        >
          <CommandInput
            placeholder={t("bulk.holder.search")}
            value={text}
            onValueChange={setText}
            autoFocus
          />
          <CommandList>
            {people.map((person) => (
              <CommandItem
                key={person.id}
                value={person.id}
                onSelect={() => {
                  onPick(person);
                  setOpen(false);
                }}
              >
                <PersonLine person={person} />
              </CommandItem>
            ))}
            {!loading && people.length === 0 && (
              <p className="px-2 py-1.5 text-sm text-muted-foreground">{t("bulk.holder.nobody")}</p>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
