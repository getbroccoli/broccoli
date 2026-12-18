import { fieldFilterOf, type FilterChip, type FieldFilter } from "@getbroccoli/web-sdk/ui";

import type { ManagementSearch } from "../managementSearch";

export type ClaimViewName = "to_pay" | "all" | "paid";

/** What the claims list asks GraphQL for. `null` means that filter is off. */
export interface ClaimQuery {
  statuses: ("TO_PAY" | "PAID")[] | null;
  employeeIds: string[] | null;
  excludedEmployeeIds: string[] | null;
  submittedFrom: string | null;
  submittedTo: string | null;
  labelIds: string[] | null;
  excludedLabelIds: string[] | null;
  unlabelled: boolean;
  labelled: boolean;
  first: number;
}

const PAGE = 200;

/** No submitted day can sit in this range. "Submitted is empty" matches nothing. */
const NO_SUBMITTED_DAY = { from: "9999-12-31", to: "0001-01-01" };

/** The claims query for this view and the filters in the address. */
export function claimQueryOf(search: ManagementSearch, view: ClaimViewName): ClaimQuery {
  return {
    statuses: view === "to_pay" ? ["TO_PAY"] : view === "paid" ? ["PAID"] : null,
    employeeIds: search.noEmployee === "1" ? [] : ids(search.employee),
    excludedEmployeeIds: ids(search.excludeEmployee),
    submittedFrom: search.noDate === "1" ? NO_SUBMITTED_DAY.from : (search.from ?? null),
    submittedTo: search.noDate === "1" ? NO_SUBMITTED_DAY.to : (search.to ?? null),
    labelIds: ids(search.labels),
    excludedLabelIds: ids(search.excludeLabels),
    unlabelled: search.unlabelled === "1",
    labelled: search.labelled === "1",
    first: PAGE,
  };
}

/** The lines export's variables: the claims query without its page size. */
export function linesQueryOf(
  search: ManagementSearch,
  view: ClaimViewName,
): Omit<ClaimQuery, "first"> {
  const query = claimQueryOf(search, view);
  return {
    statuses: query.statuses,
    employeeIds: query.employeeIds,
    excludedEmployeeIds: query.excludedEmployeeIds,
    submittedFrom: query.submittedFrom,
    submittedTo: query.submittedTo,
    labelIds: query.labelIds,
    excludedLabelIds: query.excludedLabelIds,
    unlabelled: query.unlabelled,
    labelled: query.labelled,
  };
}

/** The core export of one row per claim, for the same claims the list shows. */
export function claimExportOf(search: ManagementSearch, view: ClaimViewName) {
  const query = claimQueryOf(search, view);
  return {
    recordType: "expenses.Claim",
    filter: [
      ...(query.statuses
        ? [{ field: "status", inJson: query.statuses.map((status) => status.toLowerCase()) }]
        : []),
      ...(query.employeeIds ? [{ field: "employee", inJson: query.employeeIds }] : []),
      ...(query.excludedEmployeeIds
        ? [{ field: "employee", notInJson: query.excludedEmployeeIds }]
        : []),
      ...(query.submittedFrom || query.submittedTo
        ? [
            {
              field: "submitted",
              ...(query.submittedFrom ? { fromJson: query.submittedFrom } : {}),
              ...(query.submittedTo ? { toJson: query.submittedTo } : {}),
            },
          ]
        : []),
      ...(query.labelIds ? [{ field: "labels", inJson: query.labelIds }] : []),
      ...(query.excludedLabelIds ? [{ field: "labels", notInJson: query.excludedLabelIds }] : []),
      ...(query.unlabelled ? [{ field: "labels", isEmpty: true }] : []),
      ...(query.labelled ? [{ field: "labels", isEmpty: false }] : []),
    ],
    fields: ["title", "employee", "submitted", "status", "paidOn", "paymentMethod", "total"],
  };
}

/** The filter chips the address is showing. */
export function chipsOf(search: ManagementSearch): FilterChip[] {
  return [
    ...personChips("employee", ids(search.employee), search.noEmployee === "1"),
    ...personChips("employee", null, false, ids(search.excludeEmployee)),
    ...dateChip(search),
    ...(search.hasEmployee === "1"
      ? [{ field: "employee", operator: "isNotEmpty" as const, value: null }]
      : []),
    ...labelChips(search),
  ];
}

type ClaimFilterSearch = Pick<
  ManagementSearch,
  | "employee"
  | "excludeEmployee"
  | "noEmployee"
  | "from"
  | "to"
  | "labels"
  | "excludeLabels"
  | "unlabelled"
  | "labelled"
  | "noDate"
  | "hasDate"
  | "hasEmployee"
>;

/** Chips that do not narrow the list yet, so the bar can keep them while a value is chosen. */
export const pendingChipsOf = (
  chips: readonly FilterChip[],
  viewerId: string | null,
): FilterChip[] => chips.filter((chip) => conditionOf(chip, viewerId) == null);

/** The address for these chips. Tab and view stay with the caller. `is me` becomes that employee. */
export function filterSearchOf(
  chips: readonly FilterChip[],
  viewerId: string | null,
): ClaimFilterSearch {
  return searchOf(readChips(chips, viewerId));
}

function readChips(chips: readonly FilterChip[], viewerId: string | null) {
  let employeeIds: string[] | null = null;
  const excludedEmployees: string[] = [];
  let noEmployee = false;
  let from: string | null = null;
  let to: string | null = null;
  let labelIds: string[] | null = null;
  const excludedLabels: string[] = [];
  let unlabelled = false;
  let labelled = false;
  let noDate = false;
  let hasDate = false;
  let hasEmployee = false;
  for (const chip of chips) {
    const condition = conditionOf(chip, viewerId);
    if (!condition) continue;
    if (condition.field === "employee") {
      ({ employeeIds, noEmployee, hasEmployee } = employeeOf(
        condition,
        employeeIds,
        noEmployee,
        hasEmployee,
      ));
      if (condition.notInJson) excludedEmployees.push(...strings(condition.notInJson));
    }
    if (condition.field === "submitted") {
      ({ from, to, noDate, hasDate } = submittedOf(condition, { from, to, noDate, hasDate }));
    }
    if (condition.field === "labels") {
      ({ labelIds, unlabelled, labelled } = labelsOf(condition, labelIds, unlabelled, labelled));
      if (condition.notInJson) excludedLabels.push(...strings(condition.notInJson));
    }
  }
  return {
    employeeIds,
    excludedEmployees,
    noEmployee,
    from,
    to,
    labelIds,
    excludedLabels,
    unlabelled,
    labelled,
    noDate,
    hasDate,
    hasEmployee,
  };
}

function searchOf(found: {
  employeeIds: string[] | null;
  excludedEmployees: string[];
  noEmployee: boolean;
  from: string | null;
  to: string | null;
  labelIds: string[] | null;
  excludedLabels: string[];
  unlabelled: boolean;
  labelled: boolean;
  noDate: boolean;
  hasDate: boolean;
  hasEmployee: boolean;
}): ClaimFilterSearch {
  return {
    ...(found.employeeIds && found.employeeIds.length > 0
      ? { employee: found.employeeIds.join(",") }
      : {}),
    ...(found.excludedEmployees.length > 0
      ? { excludeEmployee: found.excludedEmployees.join(",") }
      : {}),
    ...(found.noEmployee || found.employeeIds?.length === 0 ? { noEmployee: "1" } : {}),
    ...(found.from ? { from: found.from } : {}),
    ...(found.to ? { to: found.to } : {}),
    ...(found.labelIds && found.labelIds.length > 0 ? { labels: found.labelIds.join(",") } : {}),
    ...(found.excludedLabels.length > 0 ? { excludeLabels: found.excludedLabels.join(",") } : {}),
    ...(found.unlabelled ? { unlabelled: "1" } : {}),
    ...(found.labelled ? { labelled: "1" } : {}),
    ...(found.noDate ? { noDate: "1" } : {}),
    ...(found.hasDate ? { hasDate: "1" } : {}),
    ...(found.hasEmployee ? { hasEmployee: "1" } : {}),
  };
}

function conditionOf(chip: FilterChip, viewerId: string | null): FieldFilter | null {
  if (chip.operator === "isMe")
    return viewerId ? { field: chip.field, equalsJson: viewerId } : null;
  return fieldFilterOf(chip);
}

function submittedOf(
  condition: FieldFilter,
  bounds: { from: string | null; to: string | null; noDate: boolean; hasDate: boolean },
) {
  const next = { ...bounds };
  if (condition.isEmpty === true) next.noDate = true;
  if (condition.isEmpty === false) next.hasDate = true;
  if (typeof condition.equalsJson === "string") {
    next.from = later(next.from, condition.equalsJson);
    next.to = earlier(next.to, condition.equalsJson);
  }
  next.from = later(next.from, condition.fromJson);
  next.to = earlier(next.to, condition.toJson);
  return next;
}

function employeeOf(
  condition: FieldFilter,
  current: string[] | null,
  nobody: boolean,
  hasEmployee: boolean,
) {
  if (condition.isEmpty === true) {
    return { employeeIds: [] as string[], noEmployee: true, hasEmployee };
  }
  if (condition.isEmpty === false) {
    return { employeeIds: current, noEmployee: nobody, hasEmployee: true };
  }
  const picked = condition.inJson ?? (condition.equalsJson != null ? [condition.equalsJson] : null);
  if (!picked) return { employeeIds: current, noEmployee: nobody, hasEmployee };
  return { employeeIds: intersect(current, strings(picked)), noEmployee: nobody, hasEmployee };
}

function labelsOf(
  condition: FieldFilter,
  current: string[] | null,
  unlabelled: boolean,
  labelled: boolean,
) {
  if (condition.isEmpty === true) return { labelIds: current, unlabelled: true, labelled };
  if (condition.isEmpty === false) return { labelIds: current, unlabelled, labelled: true };
  const next = condition.inJson ?? (condition.equalsJson != null ? [condition.equalsJson] : null);
  if (!next) return { labelIds: current, unlabelled, labelled };
  return { labelIds: intersect(current, strings(next)), unlabelled, labelled };
}

function personChips(
  field: string,
  included: string[] | null,
  nobody: boolean,
  excluded: string[] | null = null,
): FilterChip[] {
  if (nobody) return [{ field, operator: "isEmpty", value: null }];
  if (excluded && excluded.length > 0) return [{ field, operator: "notAnyOf", value: excluded }];
  if (!included || included.length === 0) return [];
  return [{ field, operator: "isAnyOf", value: included }];
}

function dateChip(search: ManagementSearch): FilterChip[] {
  if (search.noDate === "1") return [{ field: "submitted", operator: "isEmpty", value: null }];
  if (search.from && search.to && search.from === search.to) {
    return [{ field: "submitted", operator: "is", value: search.from }];
  }
  if (search.from && search.to) {
    return [{ field: "submitted", operator: "between", value: [search.from, search.to] }];
  }
  if (search.from) return [{ field: "submitted", operator: "atLeast", value: search.from }];
  if (search.to) return [{ field: "submitted", operator: "atMost", value: search.to }];
  if (search.hasDate === "1") return [{ field: "submitted", operator: "isNotEmpty", value: null }];
  return [];
}

function labelChips(search: ManagementSearch): FilterChip[] {
  const chips: FilterChip[] = [];
  if (search.unlabelled === "1") chips.push({ field: "labels", operator: "isEmpty", value: null });
  if (search.labelled === "1") chips.push({ field: "labels", operator: "isNotEmpty", value: null });
  const included = ids(search.labels);
  const excluded = ids(search.excludeLabels);
  if (included && included.length > 0)
    chips.push({ field: "labels", operator: "isAnyOf", value: included });
  if (excluded?.length) chips.push({ field: "labels", operator: "notAnyOf", value: excluded });
  return chips;
}

function ids(value: string | undefined): string[] | null {
  if (!value) return null;
  return value.split(",").filter(Boolean);
}

function strings(values: readonly unknown[]): string[] {
  return values.filter((value): value is string => typeof value === "string");
}

function intersect(current: string[] | null, next: readonly string[]): string[] {
  if (current === null) return [...next];
  const allowed = new Set(next);
  return current.filter((id) => allowed.has(id));
}

function later(current: string | null, next: unknown): string | null {
  if (typeof next !== "string") return current;
  if (!current || next > current) return next;
  return current;
}

function earlier(current: string | null, next: unknown): string | null {
  if (typeof next !== "string") return current;
  if (!current || next < current) return next;
  return current;
}
