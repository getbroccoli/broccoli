import { formatDay, parseCalendarDate } from "@getbroccoli/sdk/dates";
import type { Orm } from "@getbroccoli/sdk/db";
import { moneyText } from "@getbroccoli/sdk/money";
import type { ApprovalDetail } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { categoryRepository, type ExpenseCategory, expenseRepository, inSnapshot } from "../db";
import { expenseProperty, readableExpenses } from "./expenseRecordType";
import { type ExpenseView, expenseViews } from "./expenseView";

/** What an approver reads about each of these expenses they may read, by expense id. */
export function expenseApprovalDetails(orm: Orm) {
  return async (
    ctx: SecurityContext,
    ids: readonly string[],
  ): Promise<Map<string, readonly ApprovalDetail[]>> => {
    const readable = await readableExpenses(ctx, expenseProperty(orm));
    const views = await inSnapshot(orm, async (db) =>
      expenseViews(db, await expenseRepository(db).findByIds(ids, readable)),
    );
    const categoryIds = new Set(
      views.flatMap(({ lines }) => lines.flatMap(({ categoryId }) => categoryId ?? [])),
    );
    const categories = await categoryRepository(orm).findByIds([...categoryIds]);
    const byId = new Map(categories.map((category) => [category.id, category]));
    return new Map(views.map((view) => [view.id, detailsOf(view, byId)]));
  };
}

function detailsOf(
  view: ExpenseView,
  categories: ReadonlyMap<string, ExpenseCategory>,
): ApprovalDetail[] {
  const { mileage, perDiem, foreign } = view;
  const used = view.lines.flatMap(({ categoryId }) => categories.get(categoryId ?? "") ?? []);
  const names = new Set(used.map(({ name }) => name));
  const showPeople = view.people > 1 || used.some(({ limitBasis }) => limitBasis === "per_person");
  return [
    ...detail("Merchant", view.merchant),
    ...detail("Total", view.total && moneyText(view.total)),
    ...detail("Paid in", foreign && moneyText(foreign.total)),
    ...detail("Date", view.spendDate && shownDay(view.spendDate)),
    ...detail("Category", [...names].join(", ")),
    ...detail("People", showPeople ? view.people.toLocaleString("en-GB") : null),
    ...detail("Journey", mileage && journeyText(mileage)),
    ...detail("Purpose", mileage && mileage.purpose),
    ...detail("Trip", perDiem && tripText(perDiem)),
    ...detail("Description", view.description),
  ];
}

function detail(label: string, value: string | null): ApprovalDetail[] {
  return value ? [{ label, value }] : [];
}

function journeyText(journey: NonNullable<ExpenseView["mileage"]>): string {
  const { origin, destination, returnJourney, miles } = journey;
  return `${origin} to ${destination}${returnJourney ? " and back" : ""}, ${Number(miles).toLocaleString("en-GB")} miles`;
}

/** Local "YYYY-MM-DDTHH:mm" times as "7 Dec 2026 08:00 to 8 Dec 2026 18:00". */
function tripText({ leaveAt, returnAt }: NonNullable<ExpenseView["perDiem"]>): string {
  return [leaveAt, returnAt]
    .map((at) => `${shownDay(at.slice(0, 10))} ${at.slice(11, 16)}`)
    .join(" to ");
}

function shownDay(day: string): string {
  const date = parseCalendarDate(day);
  return date ? formatDay(date) : day;
}
