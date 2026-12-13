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
};

/** One "Set field" menu for each field a list lets the viewer change on every checked row. */
export function BulkSetFields({ recordType, fields, rows, selectedIds, onChanged }: Props) {
  const [save] = usePayloadMutation(SaveRecordFieldDocument);
  const setField = async (field: string, valueOf: (row: ListRow) => unknown) => {
    const targets = rows.filter(
      (row) => selectedIds.has(row.id) && row.canUpdate && row.editableFields?.includes(field),
    );
    const saved: ListRow[] = [];
    for (const row of targets) {
      const input = { recordType, recordId: row.id, field, valueJson: valueOf(row) };
      await save({ variables: { input } }).then(
        () => saved.push(row),
        () => undefined,
      );
    }
    const notChanged = selectedIds.size - saved.length;
    if (saved.length > 0) onChanged();
    const message = t("processes.list.bulkSet.done", { count: String(saved.length) });
    const undo = {
      label: t("processes.list.bulkSet.undo"),
      onClick: () => void setField(field, (row) => row.values[field] ?? null),
    };
    if (notChanged > 0) {
      toast.warning(
        t("processes.list.bulkSet.notChanged", {
          count: String(notChanged),
          total: String(selectedIds.size),
        }),
        saved.length > 0 ? { description: message, action: undo } : undefined,
      );
    } else toast.success(message, { action: undo });
  };
  return fields.map((field) => (
    <SetFieldMenu
      key={field.name}
      field={field}
      onSet={(value) => void setField(field.name, () => value)}
    />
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
      </PopoverContent>
    </Popover>
  );
}
