/** A tab of the Expenses page: the person's own expenses or claims, or everyone's. */
export type ExpensesList = "expenses" | "claims" | "everyones-expenses" | "everyones-claims";

/** Where an expense or a claim was opened from, kept in its history state so its back link returns there. */
export type Origin =
  { expensesList: ExpensesList } | { expensesClaim: { id: string; title: string } };

/**
 * The history state for a link to a record: `<Link state={openedFrom({ expensesList: "claims" })}>`.
 * An `object`, as modules can't add their keys to the router's own state type.
 */
export function openedFrom(origin: Origin): object {
  return origin;
}

/** Reads where a page was opened from; null after a link from elsewhere, such as an email. */
export function originOf(state: unknown): Origin | null {
  const { expensesList, expensesClaim } = (state ?? {}) as {
    expensesList?: unknown;
    expensesClaim?: { id?: unknown; title?: unknown };
  };
  if (isExpensesList(expensesList)) return { expensesList };
  if (typeof expensesClaim?.id === "string" && typeof expensesClaim.title === "string") {
    return { expensesClaim: { id: expensesClaim.id, title: expensesClaim.title } };
  }
  return null;
}

/** The list that holds a record: everyone's only for somebody else's, and only for people who pay claims. */
export function fallbackList({
  kind,
  own,
  canPay,
}: {
  kind: "expenses" | "claims";
  own: boolean;
  canPay: boolean;
}): ExpensesList {
  return own || !canPay ? kind : `everyones-${kind}`;
}

const LISTS: readonly unknown[] = [
  "expenses",
  "claims",
  "everyones-expenses",
  "everyones-claims",
] satisfies ExpensesList[];

function isExpensesList(value: unknown): value is ExpensesList {
  return LISTS.includes(value);
}
