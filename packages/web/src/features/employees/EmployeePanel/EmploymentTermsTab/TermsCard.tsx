import { addDays } from "@getbroccoli/web-sdk/format";
import {
  companyToday,
  type EmploymentTermsPart,
  shortDate,
  type TermsTabEdit,
} from "@getbroccoli/web-sdk/terms";
import { Button, cn } from "@getbroccoli/web-sdk/ui";

import type { EmploymentTermsTab_TermsFragment } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { ModulePart } from "@/lib/modules";

import { ChangeTermsForm } from "../../ChangeTermsForm";
import { plannedNoTerms, termsPeriodsOn } from "./employmentTermsView";
import { PlannedMove } from "./PlannedMove";
import { TermsLastChange } from "./TermsLastChange";
import { TermsName } from "./TermsName";
import { TermsRows } from "./TermsRows";
import type { OwnWeekEdit } from "./useOwnWeekEdit";
import type { TermsChange } from "./useTermsChange";
import { isOpen } from "./useTermsTabEdits";
import { employmentTermsParts } from "../moduleParts";

type Props = {
  employeeId: string;
  firstName: string;
  employmentTerms: EmploymentTermsTab_TermsFragment;
  /** The person reads about themselves: "your terms", "Your own". */
  viewerIsPerson: boolean;
  /** Admins see each terms' name as a link to its settings. */
  linksToSettings: boolean;
  /** Admins move the person to other terms here; null for everyone else. */
  change: TermsChange | null;
  /** Admins edit the person's own week here; null for everyone else. */
  weekEdit: OwnWeekEdit | null;
  /** Admins edit what modules keep on the person's terms here, by its part; null for everyone else. */
  partEdits: Map<EmploymentTermsPart, TermsTabEdit> | null;
};

/**
 * A person's terms, working week and what modules keep on them, such as each time off type's rules,
 * today and planned, and earlier terms; for admins, Change terms opens in place and marks what the
 * move changes.
 */
export function TermsCard({
  employeeId,
  firstName,
  employmentTerms,
  viewerIsPerson,
  linksToSettings,
  change,
  weekEdit,
  partEdits,
}: Props) {
  const { periods } = employmentTerms;
  const parts = employmentTermsParts.useParts();
  const today = companyToday();
  const { current, planned: plannedPeriods, earlier } = termsPeriodsOn(periods, today);
  const planned = [
    ...plannedPeriods.map((period) => ({ ...period, startDate: period.startDate! })),
    ...plannedNoTerms(periods, today).map((startDate) => ({
      termsId: null,
      termsName: t("changeTerms.noTerms"),
      startDate,
    })),
  ].toSorted((a, b) => a.startDate.localeCompare(b.startDate));
  const termsOn = (date: string) => termsPeriodsOn(periods, date).current;
  const termsNameOn = (date: string) => termsOn(date)?.termsName ?? "";
  const editing = change?.open ?? false;
  const otherEdit = Boolean(weekEdit?.mode) || [...(partEdits?.values() ?? [])].some(isOpen);
  const changeDate = change?.value.startDate ?? today;

  return (
    <section aria-labelledby="employee-terms" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2
          id="employee-terms"
          className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
        >
          {t("people.panel.terms.title")}
        </h2>
        {change && (
          <Button
            variant="ghost"
            size="sm"
            disabled={editing || otherEdit}
            onClick={() => change.start(employmentTerms.earliestChange)}
          >
            {t("people.panel.terms.change")}
          </Button>
        )}
      </div>
      <div
        className={cn(
          "overflow-hidden rounded-xl border bg-card",
          editing ? "border-foreground" : "border-border",
        )}
      >
        {change?.open && (
          <div className="border-b border-border bg-sidebar px-3 py-3">
            <ChangeTermsForm
              value={change.value}
              onChange={change.edit}
              earliest={change.earliest}
              currentTermsId={current?.termsId}
              hint={[
                t("changeTerms.hint", { terms: termsNameOn(addDays(changeDate, -1)) }),
                change.after && t("changeTerms.hintMarked", { date: shortDate(changeDate) }),
              ]
                .filter(Boolean)
                .join(" ")}
              error={change.error}
              disabled={change.saving}
            />
          </div>
        )}
        <div className="flex flex-wrap items-baseline gap-x-2.5 border-b border-border bg-sidebar px-3 py-2.5">
          {current ? (
            <>
              <TermsName period={current} linksToSettings={linksToSettings} />
              <span className="text-[13px] text-muted-foreground">
                {current.startDate
                  ? t("people.panel.terms.since", { date: shortDate(current.startDate) })
                  : t("people.panel.terms.sinceStart")}
              </span>
            </>
          ) : (
            <span className="text-sm text-muted-foreground">{t("people.panel.terms.noTerms")}</span>
          )}
        </div>
        {planned.map((period, index) => (
          <PlannedMove
            key={period.startDate}
            employeeId={employeeId}
            firstName={firstName}
            period={period}
            staysOn={(index === 0 ? current : planned[index - 1])?.termsName ?? ""}
            linksToSettings={linksToSettings}
            canCancel={Boolean(change) && !editing && !otherEdit}
          />
        ))}
        <TermsRows
          employmentTerms={employmentTerms}
          termsNameOn={termsNameOn}
          currentTermsName={current?.termsName ?? ""}
          firstName={firstName}
          viewerIsPerson={viewerIsPerson}
          employeeId={employeeId}
          weekEdit={weekEdit}
          partEdits={partEdits}
          locked={editing}
          earliest={employmentTerms.earliestChange}
          termsOn={termsOn}
          change={
            change?.before && change.after
              ? { before: change.before, after: change.after, date: changeDate }
              : null
          }
          move={change?.move ?? null}
        />
        {parts.map(
          (part, index) =>
            part.Note && (
              <ModulePart
                key={index}
                name={`employment terms note ${employmentTermsParts.moduleOf(part)}`}
                loading={null}
                // Only an extra line under the rows, so a failure leaves it out.
                failed={null}
              >
                <part.Note employeeId={employeeId} />
              </ModulePart>
            ),
        )}
        {earlier.length > 0 && (
          <details className="border-t border-border/60 px-3 py-2 text-[13px]">
            <summary className="cursor-pointer text-muted-foreground">
              {t("people.panel.terms.earlier", { count: String(earlier.length) })}
            </summary>
            <ul className="mt-1.5 flex flex-col gap-1">
              {earlier.map((period) => (
                <li key={period.startDate ?? "first"} className="flex flex-wrap gap-x-2">
                  <TermsName period={period} linksToSettings={linksToSettings} />
                  <span className="text-muted-foreground">
                    {t("people.panel.terms.earlierPeriod", {
                      from: period.startDate
                        ? shortDate(period.startDate)
                        : t("people.panel.terms.sinceStart"),
                      until: shortDate(period.endDate ?? ""),
                    })}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <TermsLastChange employeeId={employeeId} />
    </section>
  );
}
