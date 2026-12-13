import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@getbroccoli/web-sdk/ui";
import { useId, useState } from "react";
import { toast } from "sonner";

import { SaveRecordFieldDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import type { ListField } from "./listField";
import { type FormValue, RecordFormField } from "./RecordFormField";
import type { ListRow } from "./RecordListRows";

type Props = {
  recordType: string;
  fields: ListField[];
  rows: ListRow[];
  selectedIds: ReadonlySet<string>;
  /** Reads the list again and ends the selection once something changed. */
  onChanged: () => void;
  /** Reads the list again, keeping the selection. */
  refresh: () => void;
};

/** One "Set field" menu for each field a list lets the viewer change on every checked row. */
export function BulkSetFields({
  recordType,
  fields,
  rows,
  selectedIds,
  onChanged,
  refresh,
}: Props) {
  const [save] = usePayloadMutation(SaveRecordFieldDocument);
  const setField = async (
    field: string,
    targets: ListRow[],
    valueOf: (row: ListRow) => unknown,
  ) => {
    const results = await Promise.all(
      targets.map((row) =>
        save({
          variables: { input: { recordType, recordId: row.id, field, valueJson: valueOf(row) } },
        }).then(
          () => row,
          () => undefined,
        ),
      ),
    );
    return results.filter((row) => row !== undefined);
  };
  const apply = async (field: string, value: unknown) => {
    const targets = rows.filter(
      (row) => selectedIds.has(row.id) && row.canUpdate && row.editableFields?.includes(field),
    );
    const saved = await setField(field, targets, () => value);
    const notChanged = selectedIds.size - saved.length;
    if (saved.length > 0) onChanged();
    const message = t("processes.list.bulkSet.done", { count: String(saved.length) });
    // Undo needs every old value; a field the list did not load has none to put back.
    const undo = saved.every((row) => field in row.values) && {
      label: t("processes.list.bulkSet.undo"),
      onClick: () => void setField(field, saved, (row) => row.values[field]).then(refresh),
    };
    const action = saved.length > 0 && undo ? { action: undo } : undefined;
    if (notChanged > 0) {
      toast.warning(
        t("processes.list.bulkSet.notChanged", {
          count: String(notChanged),
          total: String(selectedIds.size),
        }),
        saved.length > 0 ? { description: message, ...action } : undefined,
      );
    } else toast.success(message, action);
  };
  return fields.map((field) => (
    <SetFieldMenu key={field.name} field={field} onSet={(value) => void apply(field.name, value)} />
  ));
}

function SetFieldMenu({ field, onSet }: { field: ListField; onSet: (value: FormValue) => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" variant="outline" size="sm" />}>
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
