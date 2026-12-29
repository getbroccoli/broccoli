import { t } from "@/i18n";

import type { CatalogRecordType, DateTrigger } from "../../definition";
import { SelectField, WholeNumberField } from "../../fields";
import { DayFields } from "../DayFields";

type Props = {
  trigger: DateTrigger;
  /** The record types with a date. */
  recordTypes: readonly CatalogRecordType[];
  onChange: (trigger: DateTrigger) => void;
};

export function DateTriggerFields({ trigger, recordTypes, onChange }: Props) {
  const recordType = recordTypes.find(({ type }) => type === trigger.recordType);
  return (
    <>
      <SelectField
        label={t("processBuilder.start.record")}
        value={trigger.recordType}
        choices={recordTypes.map(({ type, label }) => ({ value: type, label }))}
        onChange={(type) => {
          const chosen = recordTypes.find((one) => one.type === type);
          onChange({
            ...trigger,
            recordType: type,
            dateField: chosen?.dateFields[0]?.name ?? "",
          });
        }}
      />
      <SelectField
        label={t("processBuilder.start.date")}
        value={trigger.dateField}
        choices={(recordType?.dateFields ?? []).map(({ name, label }) => ({ value: name, label }))}
        onChange={(dateField) => onChange({ ...trigger, dateField })}
      />
      <DayFields
        legend={t("processBuilder.start.offset")}
        day={trigger.offset}
        onChange={({ amount, unit }) => onChange({ ...trigger, offset: { amount, unit } })}
      />
      <div className="flex flex-col gap-2">
        <WholeNumberField
          label={t("processBuilder.start.late")}
          value={trigger.maxDaysLate}
          min={0}
          onChange={(maxDaysLate) => onChange({ ...trigger, maxDaysLate })}
        />
        <p className="text-[13px] text-muted-foreground">{t("processBuilder.start.late.hint")}</p>
      </div>
    </>
  );
}
