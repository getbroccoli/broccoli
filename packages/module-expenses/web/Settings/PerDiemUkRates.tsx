import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { Input } from "@getbroccoli/web-sdk/ui";

import type { PerDiemSettingsQuery } from "../__generated__/graphql";
import { amountText } from "../ExpensePage/expenseValues";
import { t } from "../i18n";

import { PerDiemFormErrors } from "./PerDiemFormErrors";
import { HMRC_UK_MINOR, typedMinor } from "./perDiemValues";
import { RateEditButtons } from "./RateEditButtons";
import { usePerDiemSettingsForm } from "./usePerDiemSettingsForm";

type Settings = PerDiemSettingsQuery["perDiemSettings"];

/** The UK rows, in the order the table shows them. */
const ROWS = ["ukFiveHour", "ukTenHour", "ukFifteenHour", "ukLate"] as const;

type Row = (typeof ROWS)[number];

const ROW_TEXT = {
  ukFiveHour: "settings.perDiem.uk.fiveHour",
  ukTenHour: "settings.perDiem.uk.tenHour",
  ukFifteenHour: "settings.perDiem.uk.fifteenHour",
  ukLate: "settings.perDiem.uk.late",
} as const;

type Props = { settings: Settings };

/** The company's UK day rates beside HMRC's. Editing writes the company rates only. */
export function PerDiemUkRates({ settings }: Props) {
  const { draft, setDraft, invalid, saving, failure, cancel, submit } = usePerDiemSettingsForm(
    settings,
    t("settings.perDiem.uk.saved"),
    (typed: Record<Row, string>) => ukMinors(typed, settings),
  );

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">{t("settings.perDiem.uk.title")}</h2>
        <RateEditButtons
          editing={draft !== null}
          saving={saving}
          editText={t("settings.expenses.rates.edit")}
          onEdit={() => setDraft(draftOf(settings))}
          onCancel={cancel}
        />
      </div>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
            <tr className="border-b border-border">
              <th scope="col" className="px-4 py-3 font-medium">
                {t("settings.perDiem.uk.timeAway")}
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                {t("settings.perDiem.yours")}
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                {t("settings.expenses.rates.hmrc")}
              </th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row} className="border-b border-border last:border-0">
                <th scope="row" className="px-4 py-3 text-left font-medium">
                  {t(ROW_TEXT[row])}
                </th>
                <td className="px-4 py-3 text-right tabular-nums">
                  {draft ? (
                    <Input
                      aria-label={t(ROW_TEXT[row])}
                      inputMode="decimal"
                      value={draft[row]}
                      aria-invalid={
                        invalid && typedMinor(draft[row], settings[row].currency) === null
                      }
                      disabled={saving}
                      className="ml-auto h-9 w-24 text-right"
                      onChange={(event) => setDraft({ ...draft, [row]: event.target.value })}
                    />
                  ) : (
                    formatMoneyValue(settings[row])
                  )}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap text-muted-foreground tabular-nums">
                  {formatMoneyValue({
                    minor: HMRC_UK_MINOR[row],
                    currency: settings[row].currency,
                  })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PerDiemFormErrors
        invalidText={invalid ? t("settings.perDiem.amountInvalid") : null}
        failure={failure}
      />
      <p className="text-sm text-muted-foreground">{t("settings.perDiem.uk.hint")}</p>
    </form>
  );
}

function draftOf(settings: Settings): Record<Row, string> {
  return {
    ukFiveHour: amountText(settings.ukFiveHour),
    ukTenHour: amountText(settings.ukTenHour),
    ukFifteenHour: amountText(settings.ukFifteenHour),
    ukLate: amountText(settings.ukLate),
  };
}

function ukMinors(draft: Record<Row, string>, settings: Settings) {
  const [ukFiveHourMinor, ukTenHourMinor, ukFifteenHourMinor, ukLateMinor] = ROWS.map((row) =>
    typedMinor(draft[row], settings[row].currency),
  );
  if (!ukFiveHourMinor || !ukTenHourMinor || !ukFifteenHourMinor || !ukLateMinor) return null;
  return { ukFiveHourMinor, ukTenHourMinor, ukFifteenHourMinor, ukLateMinor };
}
