import { Link } from "@tanstack/react-router";

import type { EmploymentTermsQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";
import type { TermsSettingsPart } from "@/lib/modules";
import {
  calendarName,
  DraftPill,
  companyToday,
  splitVersions,
  weekSummary,
} from "@/features/termsDisplay";

import { DefaultPill } from "./DefaultPill";

type ListColumn = NonNullable<TermsSettingsPart["listColumn"]>;

type Props = {
  terms: EmploymentTermsQuery["allTerms"][number];
  /** Modules' columns, such as Annual leave today, after the week. */
  columns: readonly ListColumn[];
};

/** One set of terms' cells in the list: name, week, each module's column, and people. */
export function TermsRowCells({ terms, columns }: Props) {
  const week = splitVersions(terms.workingWeek, companyToday()).current;
  return (
    <>
      <th scope="row" className="px-4 py-3 text-left font-normal">
        <span className="flex items-center gap-2 font-semibold">
          {/* The row opens the terms too; the link gives keyboards and screen readers the way in. */}
          <Link
            to="/settings/terms/$termsId"
            params={{ termsId: terms.id }}
            onClick={(event) => event.stopPropagation()}
            className="[overflow-wrap:anywhere] hover:underline"
          >
            {terms.name}
          </Link>
          {terms.isDefault && <DefaultPill />}
          {terms.hasUnpublishedChanges && <DraftPill />}
        </span>
        {week && (
          <span className="block text-[13px] text-muted-foreground">
            {t("terms.bankHolidays", { calendar: calendarName(week.bankHolidayCalendar) })}
          </span>
        )}
      </th>
      <td className="px-4 py-3">{week ? weekSummary(week) : t("terms.week.notSet")}</td>
      {columns.map(({ header, Cell }) => (
        <td key={header} className="px-4 py-3">
          <Cell termsId={terms.id} />
        </td>
      ))}
      <td className="px-4 py-3 text-right tabular-nums">{terms.peopleCount}</td>
    </>
  );
}
