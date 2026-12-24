import { usePayloadMutation, useQuery } from "@getbroccoli/web-sdk/data";
import { Button, Input, Skeleton } from "@getbroccoli/web-sdk/ui";
import { Info } from "@phosphor-icons/react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import {
  MileageRatesDocument,
  type MileageRateVehicle,
  MyExpensesDocument,
  UpdateMileageRatesDocument,
} from "../__generated__/graphql";
import { failureText } from "../failureText";
import { t } from "../i18n";
import { carRateWarning, hmrcRateText } from "../mileageText";

/** The rate rows, in the order the settings table shows them. */
const VEHICLES = ["CAR_OR_VAN", "MOTORCYCLE", "BICYCLE", "PASSENGER"] as const;

type Rate = {
  vehicle: MileageRateVehicle;
  hmrcFirstPence: number;
  hmrcAbovePence: number;
  companyFirstPence: number;
  companyAbovePence: number;
};

type Pence = { first: string; above: string };

type Draft = Record<MileageRateVehicle, Pence>;

/** Company pence per mile, beside the HMRC rate. Editing writes the company figures only. */
export function MileageRates() {
  const { data, loading, error } = useQuery(MileageRatesDocument, { fetchPolicy: "cache-first" });
  const rates = ordered(data?.mileageRates ?? []);
  if (rates.length > 0) return <RatesTable rates={rates} />;
  if (loading) return <Skeleton className="h-64 rounded-xl" />;
  return (
    <p role="alert" className="text-sm text-destructive">
      {error ? t("settings.expenses.rates.loadFailed") : null}
    </p>
  );
}

function RatesTable({ rates }: { rates: readonly Rate[] }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => draftOf(rates));
  const [invalid, setInvalid] = useState(false);
  const [save, { loading, error, payloadError, reset }] = usePayloadMutation(
    UpdateMileageRatesDocument,
    {
      // A rate has no id, so the list query cannot be updated from the payload.
      refetch: [MileageRatesDocument, MyExpensesDocument],
    },
  );
  const failure = failureText({ payloadError, error });
  const shown = rates.map((rate) => displayed(rate, editing ? draft : null));
  const warning = shown.map(carRateWarning).find((text) => text !== null) ?? null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const input = rateInput(draft);
    if (!input) {
      setInvalid(true);
      return;
    }
    try {
      await save({ variables: { input: { rates: input } } });
      setEditing(false);
      setInvalid(false);
      toast(t("settings.expenses.rates.saved"));
    } catch {
      // The form shows the failure.
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex max-w-3xl flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">{t("settings.expenses.rates.title")}</h2>
        {editing ? (
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => {
                setEditing(false);
                setInvalid(false);
                reset();
              }}
            >
              {t("settings.expenses.cancel")}
            </Button>
            <Button type="submit" size="sm" disabled={loading}>
              {t("settings.expenses.save")}
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setDraft(draftOf(rates));
              setEditing(true);
            }}
          >
            {t("settings.expenses.rates.edit")}
          </Button>
        )}
      </div>
      <RateGrid
        rates={shown}
        editing={editing}
        draft={draft}
        disabled={loading}
        onChange={setDraft}
      />
      {invalid && <p className="text-sm text-destructive">{t("settings.expenses.rates.pence")}</p>}
      {failure && (
        <p role="alert" className="text-sm text-destructive">
          {t("settings.expenses.rates.saveFailed", { message: failure })}
        </p>
      )}
      {warning && (
        <p
          role="status"
          className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{warning}</span>
        </p>
      )}
      <p className="text-sm text-muted-foreground">{t("mileage.footnote")}</p>
    </form>
  );
}

type GridProps = {
  rates: readonly Rate[];
  editing: boolean;
  draft: Draft;
  disabled: boolean;
  onChange: (draft: Draft) => void;
};

function RateGrid({ rates, editing, draft, disabled, onChange }: GridProps) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full text-sm">
        <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
          <tr className="border-b border-border">
            <th scope="col" className="px-4 py-3 font-medium">
              {t("settings.expenses.rates.vehicle")}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              {t("settings.expenses.rates.first")}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              {t("settings.expenses.rates.above")}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              {t("settings.expenses.rates.hmrc")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rates.map((rate) => (
            <tr key={rate.vehicle} className="border-b border-border last:border-0">
              <th scope="row" className="px-4 py-3 text-left font-medium">
                {t(`mileage.vehicle.${rate.vehicle}`)}
              </th>
              <PenceCell
                editing={editing}
                value={editing ? draft[rate.vehicle].first : String(rate.companyFirstPence)}
                label={`${t(`mileage.vehicle.${rate.vehicle}`)}, ${t("settings.expenses.rates.first")}`}
                disabled={disabled}
                onChange={(first) => onChange(setPence(draft, rate.vehicle, "first", first))}
              />
              <PenceCell
                editing={editing && hasTwoRates(rate.vehicle)}
                value={
                  editing && hasTwoRates(rate.vehicle)
                    ? draft[rate.vehicle].above
                    : String(rate.companyAbovePence)
                }
                label={`${t(`mileage.vehicle.${rate.vehicle}`)}, ${t("settings.expenses.rates.above")}`}
                disabled={disabled}
                onChange={(above) => onChange(setPence(draft, rate.vehicle, "above", above))}
              />
              <td className="px-4 py-3 text-right text-muted-foreground sm:whitespace-nowrap">
                {hmrcRateText(rate.hmrcFirstPence, rate.hmrcAbovePence)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type CellProps = {
  editing: boolean;
  value: string;
  label: string;
  disabled: boolean;
  onChange: (value: string) => void;
};

function PenceCell({ editing, value, label, disabled, onChange }: CellProps) {
  return (
    <td className="px-4 py-3 text-right tabular-nums">
      {editing ? (
        <Input
          aria-label={label}
          inputMode="numeric"
          value={value}
          disabled={disabled}
          className="ml-auto h-9 w-13 text-right sm:w-20"
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        t("mileage.ratePence", { pence: value })
      )}
    </td>
  );
}

function ordered(rates: readonly Rate[]): Rate[] {
  return VEHICLES.flatMap((vehicle) => rates.filter((rate) => rate.vehicle === vehicle));
}

function draftOf(rates: readonly Rate[]): Draft {
  const draft = {} as Draft;
  for (const rate of rates) {
    draft[rate.vehicle] = {
      first: String(rate.companyFirstPence),
      above: String(hasTwoRates(rate.vehicle) ? rate.companyAbovePence : rate.companyFirstPence),
    };
  }
  return draft;
}

function displayed(rate: Rate, draft: Draft | null): Rate {
  if (!draft) return rate;
  const first = wholePence(draft[rate.vehicle].first);
  const above = wholePence(draft[rate.vehicle].above);
  if (first === null || above === null) return rate;
  return { ...rate, companyFirstPence: first, companyAbovePence: above };
}

/** Whether the rate changes above 10,000 miles; the other vehicles keep one rate. */
function hasTwoRates(vehicle: MileageRateVehicle): boolean {
  return vehicle === "CAR_OR_VAN";
}

function setPence(
  draft: Draft,
  vehicle: MileageRateVehicle,
  field: keyof Pence,
  value: string,
): Draft {
  const mirrored = hasTwoRates(vehicle)
    ? { ...draft[vehicle], [field]: value }
    : { first: value, above: value };
  return { ...draft, [vehicle]: mirrored };
}

function rateInput(draft: Draft) {
  const rates = VEHICLES.flatMap((vehicle) => {
    const row = draft[vehicle];
    if (!row) return [];
    const companyFirstPence = wholePence(row.first);
    const companyAbovePence = wholePence(hasTwoRates(vehicle) ? row.above : row.first);
    if (companyFirstPence === null || companyAbovePence === null) return [];
    return [{ vehicle, companyFirstPence, companyAbovePence }];
  });
  return rates.length === VEHICLES.length ? rates : null;
}

/** Whole pence from 0 to 999, or null when the text is not that. */
function wholePence(text: string): number | null {
  if (!/^\d{1,3}$/.test(text)) return null;
  return Number(text);
}
