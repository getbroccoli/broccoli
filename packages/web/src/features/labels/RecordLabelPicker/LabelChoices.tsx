import { Plus } from "@phosphor-icons/react";
import { Button, Checkbox, cn, Input } from "@getbroccoli/web-sdk/ui";
import { useId, useState } from "react";

import type { LabelColour } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { LabelChip } from "../LabelChip";
import { LabelChipView } from "../LabelChipView";
import { labelColoursForNew, SWATCH_CLASSES } from "../labelColours";
import { useCreateLabel, useLabels, useSetRecordLabels } from "../useLabels";

/** The record whose labels change, or for one not created yet, what takes the chosen labels' ids. */
export type LabelTarget =
  { recordType: string; recordId: string } | { onChoose: (labelIds: string[]) => void };

type Props = {
  record: LabelTarget;
  /** The ids of the labels the record holds. */
  selectedIds: readonly string[];
  /** Whether the viewer may change the record, so may create a label from here too. */
  canChange: boolean;
  busy: boolean;
  save: (write: () => Promise<unknown>) => void;
};

/** The labels a record may take: a search over the shared labels, and a new label named from it. */
export function LabelChoices({ record, selectedIds, canChange, busy, save }: Props) {
  const colourGroupId = useId();
  const [search, setSearch] = useState("");
  const [colour, setColour] = useState<LabelColour>();
  const catalogue = useLabels();
  const [createLabel, creation] = useCreateLabel();
  const [setLabels, setting] = useSetRecordLabels();
  const name = search.trim();
  const match = name.toLowerCase();
  const all = catalogue.data?.labels ?? [];
  const matches = all.filter(
    (label) =>
      (!label.archived || selectedIds.includes(label.id)) &&
      label.name.toLowerCase().includes(match),
  );
  const existing = all.find((label) => label.name.toLowerCase() === match);
  const offerCreate = Boolean(canChange && catalogue.data && name && !existing);
  const colours = labelColoursForNew(all.map((label) => label.colour));
  const chosen = colour && colours.includes(colour) ? colour : colours[0];
  const error =
    setting.payloadError?.message ??
    creation.payloadError?.message ??
    (setting.error || creation.error ? t("labels.saveFailed") : null);
  const change = async (labelIds: string[]) => {
    if ("onChoose" in record) return record.onChoose(labelIds);
    await setLabels({ variables: { input: { ...record, labelIds } } }).catch(() => undefined);
  };
  const create = async () => {
    try {
      const { label } = await createLabel({
        variables: { input: { ...("onChoose" in record ? {} : record), name, colour: chosen } },
      });
      if (label) {
        setSearch("");
        await change([...selectedIds, label.id]);
      }
    } catch {
      void catalogue.refetch().catch(() => undefined);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <Input
        autoFocus
        value={search}
        readOnly={busy}
        placeholder={t("labels.searchOrCreate")}
        aria-label={t("labels.searchOrCreate")}
        onChange={(event) => {
          setSearch(event.target.value);
          creation.reset();
          setting.reset();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || !offerCreate) return;
          event.preventDefault();
          save(create);
        }}
      />
      <div className="max-h-56 overflow-y-auto p-1">
        {existing && !matches.includes(existing) && (
          <p className="px-2 py-1.5 text-sm wrap-anywhere text-muted-foreground">
            {t("labels.archivedMatch", { name: existing.name })}
          </p>
        )}
        {matches.map((label) => (
          <label
            key={label.id}
            className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted/60"
          >
            <Checkbox
              disabled={busy}
              checked={selectedIds.includes(label.id)}
              onCheckedChange={(checked) => {
                creation.reset();
                save(() =>
                  change(
                    checked
                      ? [...selectedIds, label.id]
                      : selectedIds.filter((id) => id !== label.id),
                  ),
                );
              }}
            />
            <LabelChip id={label.id} />
          </label>
        ))}
        {catalogue.data && !matches.length && !offerCreate && !existing && (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">
            {all.length === 0 && canChange ? t("labels.noLabels") : t("labels.noMatches")}
          </p>
        )}
      </div>
      {offerCreate && chosen && (
        <div className="grid gap-2 rounded-md border border-border p-2">
          <LabelChipView name={name} colour={chosen} />
          <fieldset className="flex items-center gap-1.5">
            <legend className="sr-only">{t("labels.colour")}</legend>
            {colours.map((option) => (
              <label key={option} className="inline-flex">
                <input
                  type="radio"
                  name={colourGroupId}
                  value={option}
                  checked={option === chosen}
                  onChange={() => setColour(option)}
                  aria-label={t(`labels.colour.${option}`)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden
                  className={cn(
                    "size-5 rounded-full ring-offset-2 ring-offset-background peer-checked:ring-2 peer-checked:ring-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring",
                    SWATCH_CLASSES[option],
                  )}
                />
              </label>
            ))}
          </fieldset>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-auto min-h-7 shrink py-1 text-left wrap-anywhere whitespace-normal"
            disabled={busy}
            onClick={() => save(create)}
          >
            <Plus aria-hidden />
            {t("labels.create", { name })}
          </Button>
        </div>
      )}
      {(error || catalogue.error) && (
        <p role="alert" className="text-sm text-destructive">
          {error ?? t("labels.loadFailed")}
        </p>
      )}
    </div>
  );
}
