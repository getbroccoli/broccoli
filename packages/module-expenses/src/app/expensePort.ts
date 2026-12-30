import { parseUuid } from "@getbroccoli/sdk";
import { type Orm, sql } from "@getbroccoli/sdk/db";
import { moneyJson } from "@getbroccoli/sdk/money";
import {
  countRecordGroups,
  countRecords,
  type FieldDescription,
  listRecords,
  type PortRecord,
  type RecordListSource,
  type RecordPort,
  type RecordProperty,
} from "@getbroccoli/sdk/records";

import {
  expenseCategorySql,
  expenseNameSql,
  expenseRepository,
  expenses,
  expenseSpentAtSql,
  findExpenseTexts,
  type StoredExpense,
} from "../db";
import { CLAIM_RECORD_TYPE } from "./claimRecordType";
import { EXPENSE, readableExpenses } from "./expenseRecordType";

/**
 * Expenses as a record list. `property` is the registration's own `shared` property, so an
 * unshared expense stays its employee's in every read.
 */
export function expensePort(orm: Orm, property: RecordProperty): RecordPort {
  const source: RecordListSource<typeof expenses> = {
    db: orm,
    table: expenses,
    id: expenses.id,
    title: expenseNameSql(),
    titleField: "expense",
    scope: { object: EXPENSE, subject: expenses.employeeId },
    property,
    fields: [...EXPENSE_FIELDS, SPENT_AT],
    columns: {
      employee: expenses.employeeId,
      date: expenses.spendDate,
      kind: expenses.kind,
      status: expenses.status,
      created: expenses.createdAt,
    },
    money: { total: { minor: expenses.totalMinor, currency: expenses.totalCurrency } },
    expressions: {
      expense: expenseNameSql(),
      category: expenseCategorySql(),
      claim: sql`coalesce(${expenses.claimId}, ${expenses.rejectedFromClaimId})`,
      [SPENT_AT.name]: expenseSpentAtSql(),
    },
    toRecord: (expense, name) => expenseRecord(expense, { name, category: null }),
  };
  return {
    label: "Expense",
    labelPlural: "Expenses",
    title: "expense",
    fields: EXPENSE_FIELDS,
    list: async (ctx, { order = NEWEST_FIRST, ...args }) => {
      const page = await listRecords(ctx, { ...args, order }, source);
      const texts = await findExpenseTexts(
        orm,
        page.edges.map(({ node }) => node.id),
      );
      return {
        ...page,
        edges: page.edges.map(({ cursor, node }) => ({
          cursor,
          node: withCategory(node, texts.get(node.id)?.category ?? null),
        })),
      };
    },
    count: (ctx, args) => countRecords(ctx, args, source),
    groups: (ctx, args) => countRecordGroups(ctx, args, source),
    read: async (ctx, ids, tx) => {
      const db = tx ?? orm;
      const rows = await expenseRepository(db).findByIds(
        ids.flatMap((id) => parseUuid(id) ?? []),
        await readableExpenses(ctx, property),
      );
      const texts = await findExpenseTexts(
        db,
        rows.map(({ id }) => id),
      );
      return new Map(
        rows.flatMap((row) => {
          const found = texts.get(row.id);
          return found ? [[row.id, expenseRecord(row, found)]] : [];
        }),
      );
    },
  };
}

/** Only for the order, which places an expense without a date yet by when it was added. */
const SPENT_AT: FieldDescription = {
  name: "spentAt",
  label: "Spent at",
  kind: "datetime",
  sortable: true,
};

const NEWEST_FIRST = { field: SPENT_AT.name, direction: "DESC" } as const;

/** A row as its record; a list fills the category after its page is read. */
function expenseRecord(
  expense: StoredExpense,
  { name, category }: { name: string; category: string | null },
): PortRecord {
  const { id, employeeId, spendDate, kind, status, totalMinor, totalCurrency } = expense;
  return {
    id,
    title: name,
    values: {
      expense: name,
      employee: employeeId,
      date: spendDate,
      category,
      claim: expense.claimId ?? expense.rejectedFromClaimId,
      kind,
      status,
      total: totalMinor === null ? null : moneyJson({ minor: totalMinor, currency: totalCurrency }),
      created: expense.createdAt.toISOString(),
    },
  };
}

function withCategory(record: PortRecord, category: string | null): PortRecord {
  return { ...record, values: { ...record.values, category } };
}

const EXPENSE_FIELDS: FieldDescription[] = [
  {
    name: "expense",
    label: "Expense",
    kind: "text",
    required: true,
    filterable: true,
    searchable: true,
    sortable: true,
  },
  { name: "employee", label: "Employee", kind: "person", filterable: true, groupable: true },
  { name: "date", label: "Date", kind: "date", filterable: true, sortable: true },
  // Text, as one expense may be under several categories: a choice would name only one.
  { name: "category", label: "Category", kind: "text", filterable: true },
  { name: "claim", label: "Claim", kind: "link", to: CLAIM_RECORD_TYPE, filterable: true },
  {
    name: "kind",
    label: "Kind",
    kind: "choice",
    options: [
      { id: "receipt", label: "Receipt" },
      { id: "mileage", label: "Mileage" },
      { id: "per_diem", label: "Per diem" },
    ],
    required: true,
    filterable: true,
    sortable: true,
    groupable: true,
  },
  {
    name: "status",
    label: "Status",
    kind: "choice",
    options: [
      { id: "not_claimed", label: "Not claimed", tone: "NEUTRAL" },
      { id: "submitted", label: "Submitted", tone: "PENDING" },
      { id: "approved", label: "Approved", tone: "POSITIVE" },
      { id: "rejected", label: "Rejected", tone: "NEGATIVE" },
    ],
    required: true,
    filterable: true,
    sortable: true,
    groupable: true,
  },
  { name: "total", label: "Total", kind: "money", currency: "company", sortable: true },
  { name: "created", label: "Created", kind: "datetime", sortable: true },
];
