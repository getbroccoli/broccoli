import { Button } from "@getbroccoli/web-sdk/ui";
import { useId } from "react";

import { t } from "@/i18n";

import type { ListField } from "../../listField";
import { type FormValue, RecordFormField } from "../../RecordFormField";

type Props = {
  field: ListField;
  onSet: (value: FormValue) => void;
};

/** A flag's two buttons, or any other field kind's own form field. */
export function FieldChoices({ field, onSet }: Props) {
  const id = useId();
  if (field.kind !== "BOOLEAN") {
    return (
      <RecordFormField
        id={id}
        field={field}
        value={null}
        shown={(personId) => personId}
        personOf={() => undefined}
        disabled={false}
        onChange={onSet}
        onPersonPicked={() => {}}
      />
    );
  }
  return (
    <div className="flex gap-2">
      {[true, false].map((value) => (
        <Button
          key={String(value)}
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onSet(value)}
        >
          {t(value ? "processes.list.bulkSet.check" : "processes.list.bulkSet.uncheck")}
        </Button>
      ))}
    </div>
  );
}
