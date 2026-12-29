import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { addFormField, type DefinitionDraft, type FormTrigger } from "../../definition";
import { SelectField } from "../../fields";
import { FormFieldFields } from "./FormFieldFields";

type Props = {
  trigger: FormTrigger;
  definition: DefinitionDraft;
  onChange: (trigger: FormTrigger) => void;
};

/** Who the form is about and what it asks. */
export function FormTriggerFields({ trigger, definition, onChange }: Props) {
  const { about, fields } = trigger;
  return (
    <>
      <SelectField
        label={t("processBuilder.start.about")}
        value={about}
        choices={ABOUT}
        onChange={(value) => onChange({ ...trigger, about: value as FormTrigger["about"] })}
      />
      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">{t("processBuilder.start.fields")}</h3>
        {fields.length === 0 && (
          <p className="text-[13px] text-muted-foreground">
            {t("processBuilder.start.fields.empty")}
          </p>
        )}
        {fields.map((field, index) => (
          <FormFieldFields
            key={field.key}
            number={index + 1}
            field={field}
            onChange={(changed) => onChange({ ...trigger, fields: fields.with(index, changed) })}
            onRemove={() => onChange({ ...trigger, fields: fields.toSpliced(index, 1) })}
          />
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => onChange(addFormField(definition, trigger))}
        >
          {t("processBuilder.start.fields.add")}
        </Button>
      </section>
    </>
  );
}

const ABOUT = (["person_starting", "chosen_person"] as const).map((value) => ({
  value,
  label: t(`processBuilder.start.about.${value}`),
}));
