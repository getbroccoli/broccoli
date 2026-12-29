import { formatCalendarDate } from "@getbroccoli/web-sdk/format";
import { DatePicker, FieldError, Input, OptionCard } from "@getbroccoli/web-sdk/ui";

import type { CarryOverLeaveYear } from "../__generated__/graphql";
import { type MessageKey, t } from "../i18n";
import { leaveYearLabel } from "./leaveYear";
import type {
  StartingBalanceDates,
  StartingBalanceDraft,
  StartingBalanceKind,
} from "./startingBalance";

type Props = {
  draft: StartingBalanceDraft;
  /** The dates of each leave year the balance can start in. */
  years: Record<CarryOverLeaveYear, StartingBalanceDates>;
  /** Whether the days typed can't be used. */
  daysInvalid: boolean;
  onChange: (draft: StartingBalanceDraft) => void;
};

/** What the admin knows, the leave year it is for, and the days with their date. */
export function StartingBalanceFields({ draft, years, daysInvalid, onChange }: Props) {
  const { period, asOf, lastAsOf } = years[draft.leaveYear];
  const change = (part: Partial<StartingBalanceDraft>) => onChange({ ...draft, ...part });
  return (
    <>
      <fieldset className="flex flex-col gap-2 disabled:pointer-events-none disabled:opacity-50">
        <legend className={`mb-2 ${LABEL}`}>
          {t("people.panel.timeOff.startingBalance.known")}
        </legend>
        {KINDS.map(({ kind, title, hint }) => (
          <OptionCard
            key={kind}
            name="starting-balance"
            value={kind}
            selected={draft.kind}
            onSelect={(value) => change({ kind: value })}
            title={t(title)}
            hint={t(hint)}
          />
        ))}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-2">
          <span className={LABEL}>{t("people.panel.timeOff.startingBalance.leaveYear")}</span>
          <select
            value={draft.leaveYear}
            className="h-8 rounded-lg border border-input bg-background px-2 text-sm disabled:opacity-50"
            onChange={(event) => {
              const leaveYear = event.target.value as CarryOverLeaveYear;
              const { useBy, asOf } = years[leaveYear];
              change({ leaveYear, useBy, asOf });
            }}
          >
            {LEAVE_YEARS.map((leaveYear) => (
              <option key={leaveYear} value={leaveYear}>
                {leaveYearLabel(years[leaveYear].period)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-2">
          <span className={LABEL}>
            {t(
              draft.kind === "EXTRA_DAYS"
                ? "people.panel.timeOff.startingBalance.extraDays"
                : "people.panel.timeOff.startingBalance.daysLeft",
            )}
          </span>
          <Input
            inputMode="decimal"
            value={draft.days}
            aria-invalid={daysInvalid}
            aria-describedby={`${DAYS_HINT_ID} ${DAYS_ERROR_ID}`}
            onChange={(event) => change({ days: event.target.value })}
          />
        </label>
        <div className="flex flex-col gap-1 sm:order-last sm:col-span-3">
          <p id={DAYS_HINT_ID} className="text-xs text-muted-foreground">
            {t(
              draft.kind === "EXTRA_DAYS"
                ? "people.panel.timeOff.startingBalance.extraDaysHint"
                : "people.panel.timeOff.startingBalance.daysLeftHint",
            )}
          </p>
          {daysInvalid && (
            <FieldError
              id={DAYS_ERROR_ID}
              message={t(
                draft.kind === "EXTRA_DAYS"
                  ? "people.panel.timeOff.startingBalance.extraDaysInvalid"
                  : "people.panel.timeOff.startingBalance.daysLeftInvalid",
              )}
            />
          )}
        </div>
        {draft.kind === "EXTRA_DAYS" ? (
          <div className="flex flex-col gap-2">
            <span className={LABEL}>{t("people.panel.timeOff.startingBalance.useBy")}</span>
            <div className="flex">
              <DatePicker
                value={draft.useBy}
                onChange={(useBy) => change({ useBy })}
                fromDate={period.start}
                toDate={period.end}
                placeholder={t("people.panel.timeOff.startingBalance.noUseBy")}
                clearLabel={t("people.panel.timeOff.startingBalance.noUseBy")}
                aria-label={t("people.panel.timeOff.startingBalance.useBy")}
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <span className={LABEL}>{t("people.panel.timeOff.startingBalance.asOf")}</span>
            {period.start === lastAsOf ? (
              <p className="flex h-8 items-center text-sm">{formatCalendarDate(asOf)}</p>
            ) : (
              <div className="flex">
                <DatePicker
                  value={draft.asOf}
                  onChange={(asOf) => change({ asOf })}
                  fromDate={period.start}
                  toDate={lastAsOf}
                  placeholder={t("people.panel.timeOff.startingBalance.asOf")}
                  aria-label={t("people.panel.timeOff.startingBalance.asOf")}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}

const DAYS_HINT_ID = "starting-balance-days-hint";
const DAYS_ERROR_ID = "starting-balance-days-error";

const LABEL = "text-[13px] font-medium text-muted-foreground";

const LEAVE_YEARS: readonly CarryOverLeaveYear[] = ["CURRENT_LEAVE_YEAR", "NEXT_LEAVE_YEAR"];

const KINDS: { kind: StartingBalanceKind; title: MessageKey; hint: MessageKey }[] = [
  {
    kind: "EXTRA_DAYS",
    title: "people.panel.timeOff.startingBalance.extra",
    hint: "people.panel.timeOff.startingBalance.extraHint",
  },
  {
    kind: "ALL_LEFT",
    title: "people.panel.timeOff.startingBalance.all",
    hint: "people.panel.timeOff.startingBalance.allHint",
  },
];
