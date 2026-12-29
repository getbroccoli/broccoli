import { useQuery } from "@getbroccoli/web-sdk/data";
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
import { CaretDown } from "@phosphor-icons/react";
import { useState } from "react";

import { PerDiemPlacesDocument, type PerDiemPlacesQuery } from "../__generated__/graphql";
import { t } from "../i18n";

type Props = {
  placeId: string | null;
  onPick: (placeId: string | null) => void;
  disabled: boolean;
  /** Ties the trigger to a visible label; a per-period picker names itself with `label` instead. */
  id?: string;
  label?: string;
  size?: "sm";
};

type Place = PerDiemPlacesQuery["perDiemRates"][number];

/** The United Kingdom or a place abroad from the per diem rates, searchable by country or city. */
export function PlacePicker({ placeId, onPick, disabled, id, label, size }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const { data, error } = useQuery(PerDiemPlacesDocument, { fetchPolicy: "cache-first" });
  const options = [
    { id: null, name: t("perDiem.uk") },
    ...(data?.perDiemRates ?? []).map((place) => ({ id: place.id, name: placeName(place) })),
  ];
  const shown = options.filter(({ name }) => name.toLowerCase().includes(search.toLowerCase()));
  const pick = (next: string | null) => {
    onPick(next);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            aria-label={label}
            type="button"
            variant="outline"
            size={size}
            disabled={disabled}
            className="justify-between font-normal"
          />
        }
      >
        {triggerText(placeId, options, error !== undefined)}
        <CaretDown aria-hidden className="text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="start">
        <Command label={t("perDiem.destination")} shouldFilter={false}>
          <CommandInput
            placeholder={t("perDiem.searchPlaces")}
            value={search}
            onValueChange={setSearch}
            autoFocus
          />
          <CommandList>
            {shown.map((option) => (
              <CommandItem
                key={option.id ?? "uk"}
                value={option.id ?? "uk"}
                onSelect={() => pick(option.id)}
              >
                {option.name}
              </CommandItem>
            ))}
            {shown.length === 0 && (
              <p className="px-2 py-1.5 text-sm text-muted-foreground">{t("perDiem.noPlaces")}</p>
            )}
          </CommandList>
          <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
            {error ? (
              <span role="alert" className="text-destructive">
                {t("perDiem.placesFailed")}
              </span>
            ) : (
              t("perDiem.placesNote")
            )}
          </p>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** "France · Paris", or the country alone when one rate covers it. */
function placeName(place: Pick<Place, "country" | "city">): string {
  return place.city ? `${place.country} · ${place.city}` : place.country;
}

/** The UK only for no place, so a place abroad never reads as the UK while places load or fail. */
function triggerText(
  placeId: string | null,
  options: readonly { id: string | null; name: string }[],
  failed: boolean,
): string {
  const found = options.find((option) => option.id === placeId);
  if (found) return found.name;
  return failed ? t("perDiem.placesFailed") : t("perDiem.placesLoading");
}
