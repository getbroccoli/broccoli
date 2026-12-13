import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@getbroccoli/web-sdk/ui";
import { use, useId, useState } from "react";
import { toast } from "sonner";

import { SaveRecordFieldOfManyDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { BulkActionsDisabled } from "./bulkAction";
import type { ListField } from "./listField";
import { type FormValue, RecordFormField } from "./RecordFormField";

type Props = {
  recordType: string;
  fields: ListField[];
  /** Every checked row, on this page or another. */
  selectedIds: ReadonlySet<string>;
  /** Reads the page again and ends the selection once something changed. */
  onChanged: () => void;
  /** Reads the page again, keeping the selection. */
  refresh: () => void;
};

type FieldValue = { recordId: string; valueJson?: unknown };

/** The most rows one "Set field" changes, as the server allows. */
const BULK_SET_MAX = 500;

/** One "Set field" menu for each field a list lets the viewer change on every checked row. */
export function BulkSetFields({ recordType, fields, selectedIds, onChanged, refresh }: Props) {
  const [save] = usePayloadMutation(SaveRecordFieldOfManyDocument);
  const [saving, setSaving] = useState(false);
  const disabled = use(BulkActionsDisabled) || saving;
  const setField = async (field: string, values: FieldValue[]) => {
    try {
      const { saved, refusedIds } = await save({
        variables: { input: { recordType, field, values } },
      });
      return { saved: saved ?? [], refused: refusedIds?.length ?? 0 };
    } catch {
      // Some rows may have saved before the request failed: the list reads them again.
      refresh();
      toast.error(t("processes.list.bulkSet.failed"));
      return undefined;
    }
  };
  const undo = async (field: string, saved: FieldValue[]) => {
    const result = await setField(field, saved);
    if (!result) return;
    refresh();
    if (result.refused > 0) {
      toast.warning(
        t("processes.list.bulkSet.notRestored", {
          count: String(result.refused),
          total: String(saved.length),
        }),
      );
    }
  };
  const apply = async (field: string, value: unknown) => {
    // An open picker sits outside the disabled bar, so a reload or a pending Set refuses here too.
    if (disabled) return;
    const total = selectedIds.size;
    if (total > BULK_SET_MAX) {
      toast.error(t("processes.list.bulkSet.tooMany", { max: String(BULK_SET_MAX) }));
      return;
    }
    setSaving(true);
    const result = await setField(
      field,
      [...selectedIds].map((recordId) => ({ recordId, valueJson: value })),
    ).finally(() => setSaving(false));
    if (!result) return;
    const { saved, refused } = result;
    if (saved.length > 0) onChanged();
    const message = t("processes.list.bulkSet.done", { count: String(saved.length) });
    const action =
      saved.length > 0
        ? {
            action: {
              label: t("processes.list.bulkSet.undo"),
              onClick: () =>
                void undo(
                  field,
                  saved.map(({ recordId, valueJson }) => ({ recordId, valueJson })),
                ),
            },
          }
        : undefined;
    if (refused > 0) {
      toast.warning(
        t("processes.list.bulkSet.notChanged", { count: String(refused), total: String(total) }),
        saved.length > 0 ? { description: message, ...action } : undefined,
      );
    } else toast.success(message, action);
  };
  return fields.map((field) => (
    <SetFieldMenu
      key={field.name}
      field={field}
      disabled={disabled}
      onSet={(value) => void apply(field.name, value)}
    />
  ));
}

type SetFieldMenuProps = {
  field: ListField;
  disabled: boolean;
  onSet: (value: FormValue) => void;
};

function SetFieldMenu({ field, disabled, onSet }: SetFieldMenuProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        render={<Button type="button" variant="outline" size="sm" />}
      >
        {t("processes.list.bulkSet.set", { field: field.label })}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64">
        {field.kind === "BOOLEAN" ? (
          <div className="flex gap-2">
            {[true, false].map((value) => (
              <Button
                key={String(value)}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setOpen(false);
                  onSet(value);
                }}
              >
                {t(value ? "processes.list.bulkSet.check" : "processes.list.bulkSet.uncheck")}
              </Button>
            ))}
          </div>
        ) : (
          <RecordFormField
            id={id}
            field={field}
            value={null}
            shown={(personId) => personId}
            personOf={() => undefined}
            disabled={false}
            onChange={(value) => {
              setOpen(false);
              onSet(value);
            }}
            onPersonPicked={() => {}}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}
