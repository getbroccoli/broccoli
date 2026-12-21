import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { Input } from "@getbroccoli/web-sdk/ui";

import type { PerDiemRatesQuery } from "../__generated__/graphql";
import { t } from "../i18n";

import { typedMinor } from "./perDiemValues";
import { RateEditButtons } from "./RateEditButtons";

/** One place abroad with its rates, as the settings list reads it. */
export type Place = PerDiemRatesQuery["perDiemRates"][number];

/** The typed company amounts of a place being edited. */
export type PlaceDraft = { over5h: string; over10h: string; fullDay: string };

/** Each period's column: its heading, the company's rate and HMRC's. */
const PERIODS = [
  {
    period: "over5h",
    text: "settings.perDiem.abroad.over5h",
    company: "companyOver5h",
    hmrc: "hmrcOver5h",
  },
  {
    period: "over10h",
    text: "settings.perDiem.abroad.over10h",
    company: "companyOver10h",
    hmrc: "hmrcOver10h",
  },
  {
    period: "fullDay",
    text: "settings.perDiem.abroad.fullDay",
    company: "companyFullDay",
    hmrc: "hmrcFullDay",
  },
] as const;

type Props = {
  place: Place;
  /** Null unless this row is being edited. */
  draft: PlaceDraft | null;
  saving: boolean;
  /** The last save was refused for an amount; the amounts that can't be read are marked. */
  invalid: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onChange: (draft: PlaceDraft) => void;
};

/** A place's row: each period shows the company's rate, or its input while editing, above HMRC's. */
export function PerDiemPlaceRow({
  place,
  draft,
  saving,
  invalid,
  onEdit,
  onCancel,
  onChange,
}: Props) {
  const name = placeName(place);
  return (
    <tr className="border-b border-border last:border-0">
      <th scope="row" className="px-4 py-3 text-left font-medium whitespace-nowrap">
        {name}
      </th>
      {PERIODS.map(({ period, text, company, hmrc }) => (
        <td key={period} className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
          {draft ? (
            <Input
              aria-label={t("settings.perDiem.abroad.input", { period: t(text), place: name })}
              inputMode="decimal"
              value={draft[period]}
              aria-invalid={invalid && typedMinor(draft[period], place.currency) === null}
              disabled={saving}
              className="ml-auto h-9 w-24 text-right"
              onChange={(event) => onChange({ ...draft, [period]: event.target.value })}
            />
          ) : (
            formatMoneyValue(place[company])
          )}
          <span className="mt-0.5 block text-xs text-muted-foreground">
            {t("settings.perDiem.hmrcAmount", { amount: formatMoneyValue(place[hmrc]) })}
          </span>
        </td>
      ))}
      <td className="px-4 py-3 text-right">
        <RateEditButtons
          editing={draft !== null}
          saving={saving}
          editText={t("settings.perDiem.editShort")}
          editLabel={t("settings.perDiem.abroad.editPlace", { place: name })}
          onEdit={onEdit}
          onCancel={onCancel}
        />
      </td>
    </tr>
  );
}

/** "France · Paris", or the country alone when one rate covers it. */
export function placeName(place: Pick<Place, "country" | "city">): string {
  return place.city
    ? t("settings.perDiem.abroad.placeName", { country: place.country, city: place.city })
    : place.country;
}
