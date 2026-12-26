import { invalidInput } from "@getbroccoli/sdk";
import { addDays, type CalendarDate, type CalendarDateRange } from "@getbroccoli/sdk/dates";

import { type CarryOverRule, NO_CARRY_OVER } from "./carryOver";
import type { NewPolicyVersion } from "./standardLeavePolicies";
import type { PolicyVersion } from "./timeOffPolicy";

/** How a type counts, as one version sets it: what an admin picks in Settings. */
export interface TimeOffRules {
  balance: PolicyVersion["balance"];
  /** Days a year for a 5-day week; null unless the balance is from an allowance. */
  entitlementDays: number | null;
  /** Null unless the balance is from an allowance. */
  bankHolidays: PolicyVersion["bankHolidays"];
  /** Null when the balance is not from an allowance, or when a change leaves it as it was. */
  carryOver: CarryOverRule | null;
}

/** The rules a type suggests to a policy that starts to offer it; carrying over is the policy's own. */
export type DefaultRules = Omit<TimeOffRules, "carryOver">;

/** What the rules may come in as. */
export interface TimeOffRulesInput {
  balance: string;
  entitlementDays?: number | null;
  bankHolidays?: string | null;
  /** Left out, the rules it changes keep theirs; new rules carry nothing over. */
  carryOver?: {
    maxDays?: number | null;
    useBy?: { month: number; day: number } | null;
  } | null;
}

/**
 * The rules as stored; refuses an unknown balance, days out of range, or missing bank holidays,
 * naming the input `field` they came in.
 */
export function parseRules(
  input: TimeOffRulesInput,
  field: "rules" | "defaultRules" = "rules",
): TimeOffRules {
  if (!BALANCES.includes(input.balance as TimeOffRules["balance"])) {
    throw invalidInput([{ field: `${field}.balance`, code: "invalid" }]);
  }
  const balance = input.balance as TimeOffRules["balance"];
  if (balance !== "balance_from_allowance") {
    return { balance, entitlementDays: null, bankHolidays: null, carryOver: null };
  }
  const days = input.entitlementDays;
  if (days == null || !isDaysAYear(days)) {
    throw invalidInput([{ field: `${field}.entitlementDays`, code: "out_of_range" }]);
  }
  if (!BANK_HOLIDAYS.includes(input.bankHolidays as never)) {
    throw invalidInput([{ field: `${field}.bankHolidays`, code: "required" }]);
  }
  return {
    balance,
    entitlementDays: days,
    bankHolidays: input.bankHolidays as TimeOffRules["bankHolidays"],
    carryOver: input.carryOver ? parseCarryOver(input.carryOver, field) : null,
  };
}

/**
 * Refuses one owner's dated rules for a type, oldest first, when a row that `changed` marks
 * follows on from the one before, or leads into the next, and they count the type differently
 * partway through a leave year. A row after a gap, such as an offer, may count any way.
 */
export function refuseCountsChangesMidYear<R extends DatedRules>(
  rows: readonly R[],
  changed: (row: R) => boolean,
) {
  const refused = rows.some(
    (row, index) =>
      index > 0 &&
      (changed(row) || changed(rows[index - 1]!)) &&
      rows[index - 1]!.endDate === addDays(row.startDate, -1) &&
      changesCountsMidYear(rows[index - 1]!, row),
  );
  if (refused) {
    throw invalidInput([{ field: "rules.balance", code: "not_leave_year_start" }]);
  }
}

/** A type's rules from a date to a date, as one owner has them. */
export interface DatedRules {
  startDate: CalendarDate;
  endDate: CalendarDate | null;
  balance: PolicyVersion["balance"];
}

/**
 * Whether `next`, following `previous`, changes how the type counts partway through a leave year.
 * shortcut: every leave year starts on 1 January; take the version's own leave year once they can differ.
 */
export function changesCountsMidYear(
  previous: Pick<PolicyVersion, "balance">,
  next: Pick<DatedRules, "balance" | "startDate">,
): boolean {
  return previous.balance !== next.balance && !next.startDate.endsWith("-01-01");
}

/**
 * The version the rules make, keeping what the form does not show from `before`: its leave year,
 * days per week and service steps, and its most days while the new days stay at or under it.
 */
export function versionFromRules(
  rules: TimeOffRules,
  before: NewPolicyVersion | null,
): NewPolicyVersion {
  if (rules.balance === "no_balance") {
    return { ...rules, leaveYear: null, carryOver: null, rules: [] };
  }
  const leaveYear = before?.leaveYear ?? FROM_1_JANUARY;
  if (rules.balance === "unlimited_balance") {
    return {
      balance: rules.balance,
      bankHolidays: null,
      leaveYear,
      carryOver: null,
      rules: [],
    };
  }
  const yearly = before?.rules.find((rule) => rule.kind === "yearly_entitlement");
  const entitlementDays = rules.entitlementDays!;
  const maxDays =
    yearly?.maxDays != null && entitlementDays <= yearly.maxDays ? yearly.maxDays : null;
  const serviceSteps = (before?.rules ?? []).flatMap((rule) =>
    rule.kind === "service_extra"
      ? [{ kind: rule.kind, afterYears: rule.afterYears, extraDays: rule.extraDays }]
      : [],
  );
  return {
    balance: rules.balance,
    bankHolidays: rules.bankHolidays,
    leaveYear,
    carryOver: rules.carryOver ?? before?.carryOver ?? NO_CARRY_OVER,
    rules: [
      {
        kind: "yearly_entitlement",
        entitlementDays,
        entitlementDaysPerWeek: yearly?.entitlementDaysPerWeek ?? 5,
        maxDays,
      },
      ...serviceSteps,
    ],
  };
}

/** The rules a version holds that a type can suggest. */
export function rulesOfVersion(version: NewPolicyVersion): DefaultRules {
  const yearly = version.rules.find((rule) => rule.kind === "yearly_entitlement");
  return {
    balance: version.balance,
    entitlementDays: yearly?.entitlementDays ?? null,
    bankHolidays: version.bankHolidays,
  };
}

/** A version's rules as history keeps them: a JSON object with its start date. */
export function rulesValue(
  version: Pick<PolicyVersion, "balance" | "bankHolidays" | "carryOver"> & {
    startDate: CalendarDate | null;
    rules: NewPolicyVersion["rules"];
  },
): string {
  const yearly = version.rules.find((rule) => rule.kind === "yearly_entitlement");
  return JSON.stringify({
    startDate: version.startDate,
    balance: version.balance,
    entitlementDays: yearly?.entitlementDays ?? null,
    bankHolidays: version.bankHolidays,
    carryOver: version.carryOver,
  });
}

/** Whether `row` is a planned stop: it ends on or after today and nothing in its owner's `lane` follows it. */
export function isPlannedStop(
  lane: readonly CalendarDateRange[],
  { endDate }: CalendarDateRange,
  today: CalendarDate,
): boolean {
  return (
    endDate !== null &&
    endDate >= today &&
    !lane.some((other) => other.startDate !== null && other.startDate > endDate)
  );
}

/** A stop as history keeps it: a JSON object with its date. */
export function stopValue(stopDate: string): string {
  return JSON.stringify({ stopDate });
}

/** The carry-over rule as stored; types do not keep one among their default rules. */
function parseCarryOver(
  { maxDays = null, useBy = null }: NonNullable<TimeOffRulesInput["carryOver"]>,
  field: "rules" | "defaultRules",
): CarryOverRule {
  if (field === "defaultRules") {
    throw invalidInput([{ field: `${field}.carryOver`, code: "invalid" }]);
  }
  if (maxDays !== null && !isDaysAYear(maxDays)) {
    throw invalidInput([{ field: `${field}.carryOver.maxDays`, code: "out_of_range" }]);
  }
  if (useBy !== null && !isDayOfEveryYear(useBy)) {
    throw invalidInput([{ field: `${field}.carryOver.useBy`, code: "invalid" }]);
  }
  return maxDays === 0 ? NO_CARRY_OVER : { maxDays, useBy };
}

function isDaysAYear(days: number): boolean {
  return days >= 0 && days <= MAX_DAYS && Number.isInteger(days * 2);
}

/** Never 29 February, which most years do not have. */
function isDayOfEveryYear({ month, day }: NonNullable<CarryOverRule["useBy"]>): boolean {
  const date = new Date(Date.UTC(2001, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const BALANCES: readonly TimeOffRules["balance"][] = [
  "balance_from_allowance",
  "unlimited_balance",
  "no_balance",
];

const BANK_HOLIDAYS = [
  "bank_holidays_on_top_of_allowance",
  "bank_holidays_included_in_allowance",
] as const;

/** The most days a year an allowance may grant: one for every day of a leap year. */
const MAX_DAYS = 366;

const FROM_1_JANUARY = { kind: "leave_year_from_fixed_date", month: 1, day: 1 } as const;
