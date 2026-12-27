import { DatePicker, Label } from "@getbroccoli/web-sdk/ui";
import { useId } from "react";

import type { RequestsQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

type Props = {
  field: RequestsQuery["processStartForms"][number]["fields"][number];
  value: string;
  onChange: (value: string) => void;
};

/** One question, asked the way its kind needs. */
export function RequestField({ field, value, onChange }: Props) {
  const id = useId();
  const { kind, required, options } = field;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>
        {required ? field.label : t("requests.optional", { label: field.label })}
      </Label>
      {kind === "DATE" && (
        <div className="flex">
          <DatePicker
            id={id}
            value={value}
            placeholder={t("requests.choose")}
            clearLabel={required ? undefined : t("requests.clear")}
            onChange={onChange}
          />
        </div>
      )}
      {kind === "CHOICE" && (
        <select
          id={id}
          value={value}
          required={required}
          onChange={(event) => onChange(event.target.value)}
          className={`${FIELD_CLASS} h-9 px-2`}
        >
          <option value="">{t("requests.choose")}</option>
          {options?.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      )}
      {kind === "TEXT" && (
        <textarea
          id={id}
          value={value}
          required={required}
          rows={2}
          maxLength={ANSWER_MAX_LENGTH}
          onChange={(event) => onChange(event.target.value)}
          className={`${FIELD_CLASS} field-sizing-content px-3 py-2`}
        />
      )}
    </div>
  );
}

/** The longest answer the API takes. */
const ANSWER_MAX_LENGTH = 2000;

const FIELD_CLASS =
  "w-full min-w-0 rounded-lg border border-input bg-background text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
