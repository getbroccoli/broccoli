import { type ReactNode, useId } from "react";
import { calendarDayOf } from "@getbroccoli/web-sdk/format";
import { DatePicker, Label } from "@getbroccoli/web-sdk/ui";

import { ASSET_CONDITIONS, type AssetCondition, type BulkChange } from "../../src/domain";
import { t } from "../i18n";

import { type ChangeValues, NO_LOCATION } from "./changeValues";
import { HolderPicker } from "./HolderPicker";

const SELECT_CLASS =
  "h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

type Props = {
  change: BulkChange;
  values: ChangeValues;
  locations: readonly { id: string; name: string }[];
  onChange: (changed: ChangeValues) => void;
};

/** The fields of the single action's dialog, for the change being made. */
export function ChangeFields({ change, values, locations, onChange }: Props) {
  const today = calendarDayOf(new Date(), "Europe/London");
  const location = (
    <LocationField
      value={values.location}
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
      <Field label={t("bulk.holder")} hint={t("bulk.holder.hint")}>
        {(ids) => (
          <HolderPicker {...ids} holder={values.holder} onPick={(holder) => onChange({ holder })} />
        )}
      </Field>
      <DayField
        label={t("bulk.from")}
        hint={t("bulk.today")}
        value={values.from}
        toDate={today}
        onChange={(from) => onChange({ from })}
      />
      <DayField
        label={t("bulk.returnBy")}
        hint={t("bulk.returnBy.hint")}
        value={values.returnBy}
        fromDate={values.from || today}
        onChange={(returnBy) => onChange({ returnBy })}
      />
      {condition}
      <p className="text-sm text-muted-foreground">{t("bulk.emailNote")}</p>
    </>
  );
}

type FieldIds = { id: string; "aria-describedby": string | undefined };

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (ids: FieldIds) => ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children({ id, "aria-describedby": hint ? hintId : undefined })}
      {hint && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

function DayField({
  label,
  hint,
  value = "",
  onChange,
  ...limits
}: {
  label: string;
  hint: string;
  value?: string;
  onChange: (day: string) => void;
  fromDate?: string;
  toDate?: string;
}) {
  return (
    <Field label={label} hint={hint}>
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
  value = "",
  onChange,
}: {
  label: string;
  value?: string;
  onChange: (condition: AssetCondition) => void;
}) {
  return (
    <Field label={label}>
      {(ids) => (
        <select
          {...ids}
          required
          className={SELECT_CLASS}
          value={value}
          onChange={(event) => onChange(event.target.value as AssetCondition)}
        >
          <option value="" disabled>
            {t("bulk.choose")}
          </option>
          {ASSET_CONDITIONS.map((condition) => (
            <option key={condition} value={condition}>
              {t(`bulk.condition.${condition}`)}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

function LocationField({
  value,
  locations,
  required,
  onChange,
}: {
  value: string | undefined;
  locations: Props["locations"];
  required: boolean;
  onChange: (id: string) => void;
}) {
  return (
    <Field label={t("bulk.location")} hint={t("bulk.location.hint")}>
      {(ids) => (
        <select
          {...ids}
          required={required}
          className={SELECT_CLASS}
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
        </select>
      )}
    </Field>
  );
}
