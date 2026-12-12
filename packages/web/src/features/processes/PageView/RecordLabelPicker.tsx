import { useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  Checkbox,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@getbroccoli/web-sdk/ui";

import {
  LabelRecordCountsDocument,
  PageRecordDocument,
  RecordHistoryDocument,
  RecordLabelsDocument,
  RecordListRowsDocument,
  SetRecordLabelsDocument,
  type LabelDetailsFragment,
} from "@/__generated__/graphql";
import { LabelChip, useCreateLabel, useLabels } from "@/features/labels";
import { t } from "@/i18n";

type Props = {
  record: { recordType: string; recordId: string };
  labels: readonly LabelDetailsFragment[];
};

export function RecordLabelPicker(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" variant="outline" size="sm" />}>
        {t("labels.editRecord")}
      </PopoverTrigger>
      <PopoverContent className="w-72" aria-label={t("labels.editRecord")}>
        {open && <LabelChoices {...props} />}
      </PopoverContent>
    </Popover>
  );
}

function LabelChoices({ record, labels }: Props) {
  const [search, setSearch] = useState("");
  const catalogue = useLabels();
  const [createLabel, creation] = useCreateLabel();
  const [setLabels, setting] = usePayloadMutation(SetRecordLabelsDocument, {
    refetch: [
      RecordLabelsDocument,
      PageRecordDocument,
      RecordListRowsDocument,
      RecordHistoryDocument,
      LabelRecordCountsDocument,
    ],
  });
  const selected = labels.map(({ id }) => id);
  const busy = creation.loading || setting.loading;
  const name = search.trim();
  const match = name.toLowerCase();
  const all = catalogue.data?.labels ?? [];
  const matches = all.filter(
    (label) =>
      (!label.archived || selected.includes(label.id)) && label.name.toLowerCase().includes(match),
  );
  const offerCreate =
    catalogue.data && name && !all.some((label) => label.name.toLowerCase() === match);
  const error =
    setting.payloadError?.message ??
    creation.payloadError?.message ??
    (setting.error || creation.error ? t("labels.saveFailed") : null);
  const change = (labelIds: string[]) =>
    setLabels({ variables: { input: { ...record, labelIds } } }).catch(() => undefined);
  const create = async () => {
    try {
      const { label } = await createLabel({ variables: { input: { ...record, name } } });
      if (label) {
        setSearch("");
        await change([...selected, label.id]);
      }
    } catch {
      void catalogue.refetch().catch(() => undefined);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <Input
        value={search}
        disabled={busy}
        maxLength={50}
        placeholder={t("labels.search")}
        aria-label={t("labels.search")}
        onChange={(event) => {
          setSearch(event.target.value);
          creation.reset();
          setting.reset();
        }}
      />
      <div className="max-h-56 overflow-y-auto p-1">
        {matches.map((label) => (
          <label
            key={label.id}
            className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted/60"
          >
            <Checkbox
              disabled={busy}
              checked={selected.includes(label.id)}
              onCheckedChange={(checked) => {
                creation.reset();
                void change(
                  checked ? [...selected, label.id] : selected.filter((id) => id !== label.id),
                );
              }}
            />
            <LabelChip {...label} />
          </label>
        ))}
        {catalogue.data && !matches.length && !offerCreate && (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">{t("labels.noMatches")}</p>
        )}
      </div>
      {offerCreate && (
        <Button type="button" variant="ghost" disabled={busy} onClick={() => void create()}>
          {t("labels.createNamed", { name })}
        </Button>
      )}
      {(error || catalogue.error) && (
        <p role="alert" className="text-sm text-destructive">
          {error ?? t("labels.loadFailed")}
        </p>
      )}
    </div>
  );
}
