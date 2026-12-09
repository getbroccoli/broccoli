import { shortDate, versionOn } from "@getbroccoli/web-sdk/terms";

import type { EmployeeTermsChangeSkipReason, RuleSource } from "@/__generated__/graphql";
import { type MessageKey, t } from "@/i18n";

import { plannedNoTerms, type TermsPeriod } from "../EmployeePanel/EmploymentTermsTab";

type Version = { source: RuleSource; startDate: string; endDate?: string | null };
type Person = { firstName: string; lastName: string };

/** A person the preview would move, as they would be after it from its date on. */
type Move = {
  employee: Person & { id: string };
  startDate: string;
  employmentTerms: {
    periods: readonly TermsPeriod[];
    workingWeek: readonly Version[];
  };
};

type Skip = { employee: Person; reason: EmployeeTermsChangeSkipReason };

/** Who a bulk move reaches and who it leaves or moves otherwise, by name. */
export interface BulkGroups {
  moving: number;
  alreadyOn: string[];
  startLater: string[];
  left: string[];
  keepOwn: string[];
  /** "Jo Clarke moves to Northern Ireland on 1 Feb 2027". */
  laterMoves: string[];
}

/** Up to three names, then "and 2 more": "A, B and C", "A, B, C and 2 more". */
export function peopleList(names: readonly string[]): string {
  if (names.length > 3) {
    return t("changeTerms.bulk.more", {
      names: names.slice(0, 3).join(", "),
      count: String(names.length - 3),
    });
  }
  if (names.length === 1) return names[0]!;
  return t("changeTerms.and", { list: names.slice(0, -1).join(", "), last: names.at(-1)! });
}

/** The preview's answer sorted into who moves and why others don't move as asked. */
export function bulkGroups({
  moves,
  skipped,
  startDate,
  keepingOwnInModules,
}: {
  moves: readonly Move[];
  skipped: readonly Skip[];
  startDate: string;
  /** Who keeps something of their own in a module, such as time off rules, by employee id. */
  keepingOwnInModules: ReadonlySet<string>;
}): BulkGroups {
  const skippedFor = (reason: Skip["reason"]) =>
    skipped.filter((skip) => skip.reason === reason).map(({ employee }) => nameOf(employee));
  return {
    moving: moves.length,
    alreadyOn: [...skippedFor("ALREADY_ON_TERMS"), ...skippedFor("ALREADY_ON_NO_TERMS")],
    left: skippedFor("LEFT_BEFORE_DATE"),
    startLater: moves.filter((move) => move.startDate > startDate).map(personOf),
    keepOwn: moves
      .filter((move) => keepsOwnWeek(move) || keepingOwnInModules.has(move.employee.id))
      .map(personOf),
    laterMoves: moves.flatMap((move) => {
      const later = move.employmentTerms.periods.find(
        (period) => period.startDate != null && period.startDate > move.startDate,
      );
      const noTerms = plannedNoTerms(move.employmentTerms.periods, move.startDate)[0];
      if (noTerms && (!later || noTerms < later.startDate!)) {
        return [
          t("changeTerms.bulk.laterNoTerms", { name: personOf(move), date: shortDate(noTerms) }),
        ];
      }
      return later
        ? [
            t("changeTerms.bulk.laterMove", {
              name: personOf(move),
              terms: later.termsName,
              date: shortDate(later.startDate!),
            }),
          ]
        : [];
    }),
  };
}

/** The quiet lines under the form, only those that apply. */
export function bulkLines({
  termsName,
  startDate,
  groups,
}: {
  termsName: string;
  startDate: string;
  groups: BulkGroups;
}): string[] {
  const date = shortDate(startDate);
  const line = (names: string[], key: MessageKey) =>
    names.length > 0 ? [t(key, { terms: termsName, date, names: peopleList(names) })] : [];
  return [
    ...line(groups.alreadyOn, "changeTerms.bulk.alreadyOn"),
    ...line(groups.startLater, "changeTerms.bulk.startLater"),
    ...line(groups.left, "changeTerms.bulk.left"),
    ...line(groups.keepOwn, "changeTerms.bulk.keepOwn"),
    ...line(groups.laterMoves, "changeTerms.bulk.laterMoves"),
  ];
}

/** "Change terms for 6 people". */
export function bulkTitle(count: number): string {
  return t("changeTerms.bulk.title", { people: peopleCount(count) });
}

/** What saving does: "Saving moves 4 people to Scotland from 1 Dec 2026.", or that nobody moves. */
export function bulkSaveLine({
  count,
  termsName,
  startDate,
  startLater,
}: {
  count: number;
  termsName: string;
  startDate: string;
  /** Some of them start after the date, so move from their start. */
  startLater: boolean;
}): string {
  const values = { people: peopleCount(count), terms: termsName, date: shortDate(startDate) };
  if (count === 0) return t("changeTerms.bulk.nobody", values);
  return t(startLater ? "changeTerms.bulk.saveLineLater" : "changeTerms.bulk.saveLine", values);
}

/**
 * The toast once saved: a move still to come, or one that applies already; only who moved when
 * some move from a later start.
 */
export function bulkSavedToast({
  movedFrom,
  termsName,
  startDate,
  today,
}: {
  /** Each moved person's date. */
  movedFrom: readonly string[];
  termsName: string;
  startDate: string;
  today: string;
}): string {
  const count = movedFrom.length;
  const values = { people: peopleCount(count), terms: termsName, date: shortDate(startDate) };
  if (movedFrom.some((date) => date !== startDate)) {
    return t("changeTerms.bulk.moved", values);
  }
  const one = count === 1;
  if (startDate > today) {
    return t(one ? "changeTerms.bulk.movesOn" : "changeTerms.bulk.moveOn", values);
  }
  return t(one ? "changeTerms.bulk.isOn" : "changeTerms.bulk.areOn", values);
}

function peopleCount(count: number): string {
  return count === 1
    ? t("changeTerms.bulk.person")
    : t("changeTerms.bulk.people", { count: String(count) });
}

function keepsOwnWeek({ startDate, employmentTerms: { workingWeek } }: Move): boolean {
  return versionOn(workingWeek, startDate)?.source === "THEIR_OWN";
}

function personOf({ employee }: Move): string {
  return nameOf(employee);
}

function nameOf({ firstName, lastName }: Person): string {
  return `${firstName} ${lastName}`;
}
