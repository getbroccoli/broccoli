import { DatePicker, Input, Label } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { ValueField } from "../definition";
import { SelectField } from "../fields";

type Props = {
  field: ValueField;
  value: string | null;
  onChange: (value: string | null) => void;
};

/** One value of the example, given the way its kind asks for. */
export function SampleValueField({ field, value, onChange }: Props) {
  const label = field.label || t("processBuilder.condition.unnamedField");
  const id = `sample-${field.name}`;
  if (field.kind === "choice" || field.options.length > 0) {
    return (
      <SelectField
        label={label}
        value={value ?? ""}
        choices={[{ value: "", label: t("processPreview.unanswered") }, ...field.options]}
        onChange={(chosen) => onChange(chosen || null)}
      />
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {field.kind === "date" ? (
        <div className="flex">
          <DatePicker
            id={id}
            value={value ?? ""}
            placeholder={t("processPreview.unanswered")}
            clearLabel={t("processBuilder.remove")}
            onChange={(day) => onChange(day || null)}
          />
        </div>
      ) : (
        <Input
          id={id}
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value || null)}
        />
      )}
    </div>
  );
}
