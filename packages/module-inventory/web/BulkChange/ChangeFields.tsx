import { type ReactNode, useId } from "react";
import { calendarDayOf } from "@getbroccoli/web-sdk/format";
import { DatePicker, FieldError, Label } from "@getbroccoli/web-sdk/ui";

import { ASSET_CONDITIONS, type AssetCondition, type BulkChange } from "../../src/domain";
import { t } from "../i18n";
import { Select } from "../Select";

import { type ChangeValues, type FieldErrors, NO_LOCATION } from "./changeValues";
import { HolderPicker } from "./HolderPicker";

type Props = {
  change: BulkChange;
  values: ChangeValues;
  /** What is wrong with a field, by the name the action knows it by. */
  errors: FieldErrors;
  locations: readonly { id: string; name: string }[];
  onChange: (changed: ChangeValues) => void;
};

/** The fields of the single action's dialog, for the change being made. */
export function ChangeFields({ change, values, errors, locations, onChange }: Props) {
  const today = calendarDayOf(new Date(), "Europe/London");
  const location = (
    <LocationField
      value={values.location}
      error={errors.location}
      locations={locations}
      required={change === "setLocation"}
      onChange={(id) => onChange({ location: id })}
    />
  );
  if (change === "setLocation") return location;
  const condition = (
    <ConditionField
      label={t(change === "handOut" ? "bulk.conditionOut" : "bulk.conditionIn")}
      value={values.condition}
      error={errors.conditionOut ?? errors.conditionIn}
      onChange={(chosen) => onChange({ condition: chosen })}
    />
  );
  if (change === "takeBack") {
    return (
      <>
        <DayField
          label={t("bulk.until")}
          hint={t("bulk.today")}
          value={values.until}
          error={errors.until}
          toDate={today}
          onChange={(until) => onChange({ until })}
        />
        {condition}
        {location}
      </>
    );
  }
  return (
    <>
      <Field label={t("bulk.holder")} error={errors.holder}>
        {(ids) => (
          <HolderPicker {...ids} holder={values.holder} onPick={(holder) => onChange({ holder })} />
        )}
      </Field>
      <DayField
        label={t("bulk.from")}
        hint={t("bulk.today")}
        value={values.from}
        error={errors.from}
        toDate={today}
        onChange={(from) => onChange({ from })}
      />
      <DayField
        label={t("bulk.returnBy")}
        hint={t("bulk.returnBy.hint")}
        value={values.returnBy}
        error={errors.returnBy}
        fromDate={values.from || today}
        onChange={(returnBy) => onChange({ returnBy })}
      />
      {condition}
      <p className="text-sm text-muted-foreground">{t("bulk.emailNote")}</p>
    </>
  );
}

type FieldIds = {
  id: string;
  "aria-describedby": string | undefined;
  "aria-invalid": boolean | undefined;
};

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (ids: FieldIds) => ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(" ");
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {hint && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {children({
        id,
        "aria-describedby": describedBy || undefined,
        "aria-invalid": error ? true : undefined,
      })}
      <FieldError id={errorId} message={error} />
    </div>
  );
}

function DayField({
  label,
  hint,
  error,
  value = "",
  onChange,
  ...limits
}: {
  label: string;
  hint: string;
  error?: string;
  value?: string;
  onChange: (day: string) => void;
  fromDate?: string;
  toDate?: string;
}) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(ids) => (
        <div className="flex">
          <DatePicker
            {...ids}
            {...limits}
            aria-label={label}
            value={value}
            placeholder={t("bulk.pickDay")}
            clearLabel={t("bulk.clearDay")}
            onChange={onChange}
          />
        </div>
      )}
    </Field>
  );
}

function ConditionField({
  label,
  error,
  value = "",
  onChange,
}: {
  label: string;
  error?: string;
  value?: string;
  onChange: (condition: AssetCondition | undefined) => void;
}) {
  return (
    <Field label={label} hint={t("bulk.condition.hint")} error={error}>
      {(ids) => (
        <Select
          {...ids}
          value={value}
          onChange={(event) =>
            onChange((event.target.value || undefined) as AssetCondition | undefined)
          }
        >
          <option value="">{t("bulk.condition.none")}</option>
          {ASSET_CONDITIONS.map((condition) => (
            <option key={condition} value={condition}>
              {t(`bulk.condition.${condition}`)}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

function LocationField({
  value,
  error,
  locations,
  required,
  onChange,
}: {
  value: string | undefined;
  error: string | undefined;
  locations: Props["locations"];
  required: boolean;
  onChange: (id: string) => void;
}) {
  return (
    <Field label={t("bulk.location")} hint={t("bulk.location.hint")} error={error}>
      {(ids) => (
        <Select
          {...ids}
          value={value ?? (required ? "" : NO_LOCATION)}
          onChange={(event) => onChange(event.target.value)}
        >
          {required && (
            <option value="" disabled>
              {t("bulk.choose")}
            </option>
          )}
          <option value={NO_LOCATION}>{t("bulk.location.none")}</option>
          {locations.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}
