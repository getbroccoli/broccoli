import { Input, Label } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { FormField } from "../../definition";
import { CheckField, LinesField, RemoveButton, SelectField } from "../../fields";

type Props = {
  number: number;
  field: FormField;
  onChange: (field: FormField) => void;
  onRemove: () => void;
};

/** One question of the form. */
export function FormFieldFields({ number, field, onChange, onRemove }: Props) {
  const name = t("processBuilder.start.fields.one", { number: String(number) });
  const id = `form-${field.key}`;
  return (
    <fieldset className="flex min-w-0 flex-col gap-3 rounded-lg border border-border p-3">
      <legend className="sr-only">{name}</legend>
      <div className="grid grid-cols-[1fr_auto] items-end gap-1">
        <div className="flex flex-col gap-2">
          <Label htmlFor={id}>{t("processBuilder.start.field.label")}</Label>
          <Input
            id={id}
            value={field.label}
            onChange={(event) => onChange({ ...field, label: event.target.value })}
          />
        </div>
        <RemoveButton name={field.label || name} onRemove={onRemove} />
      </div>
      <SelectField
        label={t("processBuilder.start.field.kind")}
        value={field.kind}
        choices={KINDS}
        onChange={(kind) => onChange(withKind(field, kind as FormField["kind"]))}
      />
      {field.kind === "choice" && (
        <LinesField
          label={t("processBuilder.start.field.options")}
          lines={field.options ?? []}
          onChange={(options) => onChange({ ...field, options })}
        />
      )}
      <CheckField
        label={t("processBuilder.start.field.required")}
        checked={field.required}
        onChange={(required) => onChange({ ...field, required })}
      />
    </fieldset>
  );
}

const KINDS = (["text", "date", "choice"] as const).map((value) => ({
  value,
  label: t(`processBuilder.start.field.kind.${value}`),
}));

/** Only a choice has a list. */
function withKind({ options = [], ...field }: FormField, kind: FormField["kind"]): FormField {
  return kind === "choice" ? { ...field, kind, options } : { ...field, kind };
}
