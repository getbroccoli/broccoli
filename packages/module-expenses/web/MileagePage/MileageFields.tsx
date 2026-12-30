import { companyToday } from "@getbroccoli/web-sdk/terms";
import { DatePicker, Input, Label, Switch } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { useFieldProblem } from "../fieldProblem";
import { t } from "../i18n";
import { drivingDistanceText, eachWayMiles } from "../mileageText";
import { SELECT_CLASS } from "../ExpensePage/fieldStyles";

import { MapsLink } from "./MapsLink";
import { JOURNEY_VEHICLES, type MileageValues } from "./mileageValues";
import { useDrivingDistance } from "./useDrivingDistance";

type Props = {
  values: MileageValues;
  onChange: (values: MileageValues) => void;
  disabled: boolean;
};

/** The journey's fields. Labels sit above the inputs, and the amount lives beside them. */
export function MileageFields({ values, onChange, disabled }: Props) {
  const set = (change: Partial<MileageValues>) => onChange({ ...values, ...change });
  const eachWay = values.returnJourney ? eachWayMiles(values.miles) : null;
  const { sendsAddresses, loading, distance, lookUp } = useDrivingDistance(values);
  const hasBothAddresses = values.origin.trim() !== "" && values.destination.trim() !== "";
  const problemOf = useFieldProblem();
  const passengersLocked = disabled || values.vehicle !== "CAR_OR_VAN";

  return (
    <div className="flex flex-col gap-4">
      <Field id="mileage-from" label={t("mileage.from")}>
        <Input
          id="mileage-from"
          required
          maxLength={200}
          value={values.origin}
          disabled={disabled}
          onChange={(event) => set({ origin: event.target.value })}
          onBlur={lookUp}
          {...problemOf("origin").input}
        />
        {problemOf("origin").note}
      </Field>
      <Field id="mileage-to" label={t("mileage.to")}>
        <Input
          id="mileage-to"
          required
          maxLength={200}
          value={values.destination}
          disabled={disabled}
          onChange={(event) => set({ destination: event.target.value })}
          onBlur={lookUp}
          {...problemOf("destination").input}
        />
        {problemOf("destination").note}
      </Field>
      {sendsAddresses && !disabled && <AddressesSent />}
      {hasBothAddresses && <MapsLink journey={values} />}
      <div className="flex items-center gap-3">
        <Switch
          id="mileage-return"
          checked={values.returnJourney}
          disabled={disabled}
          onCheckedChange={(returnJourney) => set({ returnJourney })}
        />
        <Label htmlFor="mileage-return">{t("mileage.return")}</Label>
      </div>
      <Field
        id="mileage-miles"
        label={values.returnJourney ? t("mileage.distanceReturn") : t("mileage.distance")}
      >
        <div className="relative">
          <Input
            id="mileage-miles"
            required
            inputMode="decimal"
            value={values.miles}
            disabled={disabled}
            className="pr-16"
            onChange={(event) => set({ miles: event.target.value })}
            {...problemOf("miles").input}
          />
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
            {t("mileage.milesUnit")}
          </span>
        </div>
        {problemOf("miles").note}
        {eachWay && (
          <p className="text-xs text-muted-foreground">
            {t("mileage.eachWay", { miles: eachWay })}
          </p>
        )}
        {/* Keeps its line before it speaks, so an answer on blur moves nothing from under the click that caused it. */}
        {sendsAddresses && hasBothAddresses && (
          <p role="status" className="min-h-5 text-sm">
            {loading
              ? t("mileage.distance.loading")
              : distance && drivingDistanceText(distance, values.returnJourney)}
          </p>
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="mileage-vehicle" label={t("mileage.vehicle")}>
          <select
            id="mileage-vehicle"
            value={values.vehicle}
            disabled={disabled}
            className={SELECT_CLASS}
            onChange={(event) => {
              const vehicle = event.target.value as MileageValues["vehicle"];
              set({ vehicle, passengers: vehicle === "CAR_OR_VAN" ? values.passengers : "0" });
            }}
          >
            {JOURNEY_VEHICLES.map((vehicle) => (
              <option key={vehicle} value={vehicle}>
                {t(`mileage.vehicle.${vehicle}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field id="mileage-passengers" label={t("mileage.passengers")}>
          <Input
            id="mileage-passengers"
            inputMode="numeric"
            value={passengersLocked ? "0" : values.passengers}
            disabled={passengersLocked}
            onChange={(event) => set({ passengers: event.target.value })}
            {...problemOf("passengers").input}
          />
          {problemOf("passengers").note}
        </Field>
      </div>
      <Field id="mileage-date" label={t("expense.date")}>
        <div className="flex">
          <DatePicker
            id="mileage-date"
            aria-label={t("expense.date")}
            value={values.spendDate}
            placeholder={t("expense.pickDate")}
            toDate={companyToday()}
            disabled={disabled}
            onChange={(spendDate) => set({ spendDate })}
            {...problemOf("spendDate").input}
          />
        </div>
        {problemOf("spendDate").note}
      </Field>
      <Field id="mileage-purpose" label={t("expense.description")}>
        <textarea
          id="mileage-purpose"
          rows={2}
          maxLength={200}
          value={values.purpose}
          disabled={disabled}
          onChange={(event) => set({ purpose: event.target.value })}
          className="min-h-16 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
        />
      </Field>
    </div>
  );
}

/** Tells people where their addresses go, before they type them. */
function AddressesSent() {
  return (
    <p className="text-xs text-muted-foreground">
      {t("mileage.addressesSent")}{" "}
      <GoogleLink href="https://maps.google.com/help/terms_maps/">
        {t("mileage.googleTerms")}
      </GoogleLink>
      {" · "}
      <GoogleLink href="https://policies.google.com/privacy">
        {t("mileage.googlePrivacy")}
      </GoogleLink>
    </p>
  );
}

function GoogleLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-2">
      {children}
    </a>
  );
}

type FieldProps = { id: string; label: string; children: ReactNode };

function Field({ id, label, children }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}
