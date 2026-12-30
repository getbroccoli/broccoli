import {
  changeLineOn,
  type EmploymentTermsPart,
  ruleSourceLabel,
  type TermsMove,
  type TermsTabEdit,
} from "@getbroccoli/web-sdk/terms";
import { Skeleton } from "@getbroccoli/web-sdk/ui";

import type { EmploymentTermsTab_TermsFragment } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { ModulePart, ModulePartFailed } from "@/lib/modules";
import { describeWeek } from "./employmentTermsView";
import type { OwnWeekEdit } from "./useOwnWeekEdit";
import { isOpen } from "./useTermsTabEdits";
import { WeekRow } from "./WeekRow";
import { employmentTermsParts } from "../moduleParts";

type Terms = EmploymentTermsTab_TermsFragment;

type Props = {
  employmentTerms: Terms;
  /** The terms' name on a date, for "from England and Wales". */
  termsNameOn: (date: string) => string;
  /** The terms the person is on today, for "Not offered on England and Wales". */
  currentTermsName: string;
  firstName: string;
  viewerIsPerson: boolean;
  /** A move being edited: the person's terms before and after it, read from its date. */
  change: { before: Terms; after: Terms; date: string } | null;
  /** The same move as modules preview it; null without one. */
  move: TermsMove | null;
  employeeId: string;
  /** Admins edit the person's own week; null for everyone else. */
  weekEdit: OwnWeekEdit | null;
  /** Each module's edit, by its part; null for who may not edit. */
  partEdits: Map<EmploymentTermsPart, TermsTabEdit> | null;
  /** Another edit is open on the tab. */
  locked: boolean;
  earliest: string;
  termsOn: (date: string) => { termsId: string; termsName: string } | null;
};

/** The working week row, then each module's rows, such as one per time off type, with what a move changes. */
export function TermsRows({
  employmentTerms: { workingWeek },
  termsNameOn,
  currentTermsName,
  firstName,
  viewerIsPerson,
  change,
  move,
  employeeId,
  weekEdit,
  partEdits,
  locked,
  earliest,
  termsOn,
}: Props) {
  const sourceOf = (version: { source: "FROM_THEIR_TERMS" | "THEIR_OWN"; startDate: string }) =>
    ruleSourceLabel(version.source, {
      termsName: termsNameOn(version.startDate),
      viewerIsPerson,
      personFirstName: firstName,
    });
  const parts = employmentTermsParts.useParts();
  const partOpen = [...(partEdits?.values() ?? [])].some(isOpen);

  return (
    <ul>
      <WeekRow
        employeeId={employeeId}
        firstName={firstName}
        workingWeek={workingWeek}
        sourceOf={sourceOf}
        change={
          change &&
          changeLineOn(
            change.before.workingWeek,
            change.after.workingWeek,
            change.date,
            describeWeek,
            t("people.panel.terms.noWeekLower"),
          )
        }
        edit={weekEdit}
        locked={locked || partOpen}
        earliest={earliest}
        termsNameOn={termsNameOn}
      />
      {parts.map((part, index) => {
        const { Rows } = part;
        return (
          <ModulePart
            key={index}
            name={`employment terms rows ${employmentTermsParts.moduleOf(part)}`}
            loading={Array.from({ length: 4 }, (_, row) => (
              <li key={row} className="border-b border-border/60 px-3 py-2.5 last:border-b-0">
                <Skeleton className="h-8 max-sm:h-23" />
              </li>
            ))}
            failed={
              <li className="px-3 py-2.5">
                <ModulePartFailed title={employmentTermsParts.moduleNameOf(part)} />
              </li>
            }
          >
            <Rows
              employeeId={employeeId}
              firstName={firstName}
              viewerIsPerson={viewerIsPerson}
              edit={partEdits?.get(part) ?? null}
              // Locked while the week or another module's edit is open.
              locked={
                locked ||
                Boolean(weekEdit?.mode) ||
                [...(partEdits ?? [])].some(([other, edit]) => other !== part && isOpen(edit))
              }
              earliest={earliest}
              termsOn={termsOn}
              currentTermsName={currentTermsName}
              move={move}
            />
          </ModulePart>
        );
      })}
    </ul>
  );
}
