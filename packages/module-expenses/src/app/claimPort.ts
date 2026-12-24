import { parseUuid } from "@getbroccoli/sdk";
import {
  afterKeyset,
  and,
  type Connection,
  keysetOrder,
  keysetText,
  nullsLast,
  type Orm,
  orderByKeyset,
  ormOf,
  paginate,
  sql,
} from "@getbroccoli/sdk/db";
import { dateInLondon } from "@getbroccoli/sdk/dates";
import { moneyJson } from "@getbroccoli/sdk/money";
import type {
  FieldDescription,
  PortRecord,
  RecordCondition,
  RecordListArgs,
  RecordPort,
} from "@getbroccoli/sdk/records";
import { inRecordScope, isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";
import { z } from "zod";

import {
  CLAIM_SORT_TIME,
  claimConditionWhere,
  claimRepository,
  claimWhere,
  expenseClaims,
  type ClaimFilter,
  type StoredClaim,
} from "../db";
import { claimDisplayTitle } from "../domain";
import { CLAIM } from "./claimRecordType";

/** Claims as a record list, so core can export one row per claim. Grouping stays off. */
export function claimPort(orm: Orm): RecordPort {
  return {
    label: "Claim",
    labelPlural: "Claims",
    title: "title",
    fields: CLAIM_FIELDS,
    list: (ctx, args) => listReadable(orm, ctx, args),
    read: (ctx, ids) => readReadable(orm, ctx, ids),
  };
}

const SUBMITTED = "submitted";
const PAID_ON = "paidOn";

async function listReadable(
  orm: Orm,
  ctx: SecurityContext,
  args: RecordListArgs,
): Promise<Connection<PortRecord>> {
  const scope = await ctx.recordScope(CLAIM, "read");
  if (scope === "none") return { edges: [], pageInfo: { hasNextPage: false, endCursor: null } };
  const filter = portFilterOf(args, inRecordScope(scope, expenseClaims.employeeId));
  if (args.order?.field === PAID_ON) return listByPaidOn(orm, filter, args);
  return listBySubmitted(orm, filter, args);
}

/** Submitted and paid-on cursors have different shapes, so each order pages on its own. */
function listBySubmitted(orm: Orm, filter: ClaimFilter, args: RecordListArgs) {
  return paginate(
    {
      first: args.first,
      after: args.after,
      orderBy: args.order && { field: SUBMITTED, direction: args.order.direction },
    },
    {
      order: { field: SUBMITTED, direction: "DESC" },
      keysetValues: { [SUBMITTED]: z.tuple([z.coerce.date(), z.uuid()]) },
      fetch: ({ order, after, limit }) =>
        fetchSubmitted(orm, filter, args.filter ?? [], order.direction, after, limit),
    },
  );
}

function listByPaidOn(orm: Orm, filter: ClaimFilter, args: RecordListArgs) {
  return paginate(
    {
      first: args.first,
      after: args.after,
      orderBy: { field: PAID_ON, direction: args.order?.direction ?? "ASC" },
    },
    {
      order: { field: PAID_ON, direction: "DESC" },
      keysetValues: { [PAID_ON]: z.tuple([z.boolean(), keysetText, z.uuid()]) },
      fetch: ({ order, after, limit }) =>
        fetchPaid(orm, filter, args.filter ?? [], order.direction, after, limit),
    },
  );
}

async function readReadable(
  orm: Orm,
  ctx: SecurityContext,
  ids: readonly string[],
): Promise<Map<string, PortRecord>> {
  const scope = await ctx.recordScope(CLAIM, "read");
  if (scope === "none") return new Map();
  const rows = await claimRepository(orm).findByIds(ids.flatMap((id) => parseUuid(id) ?? []));
  return new Map(
    rows
      .filter((row) => isInRecordScope(scope, row.employeeId))
      .map((row) => [row.id, portRecord(row)]),
  );
}

async function fetchSubmitted(
  orm: Orm,
  filter: ClaimFilter,
  conditions: readonly RecordCondition[],
  direction: "ASC" | "DESC",
  after: readonly unknown[] | null,
  limit: number,
) {
  const rows = await readRows(
    orm,
    filter,
    conditions,
    keysetOrder(
      [{ expression: CLAIM_SORT_TIME, descending: direction === "DESC" }],
      sql`${expenseClaims.id}`,
      false,
    ),
    after,
    limit,
  );
  return rows.map((row) => ({ node: portRecord(row), values: submittedKey(row) }));
}

async function fetchPaid(
  orm: Orm,
  filter: ClaimFilter,
  conditions: readonly RecordCondition[],
  direction: "ASC" | "DESC",
  after: readonly unknown[] | null,
  limit: number,
) {
  const rows = await readRows(
    orm,
    filter,
    conditions,
    keysetOrder(
      nullsLast(sql`${expenseClaims.paidOn}::text`, direction === "DESC"),
      sql`${expenseClaims.id}`,
      false,
    ),
    after,
    limit,
  );
  return rows.map((row) => ({ node: portRecord(row), values: paidOnKey(row) }));
}

async function readRows(
  orm: Orm,
  filter: ClaimFilter,
  conditions: readonly RecordCondition[],
  keyset: ReturnType<typeof keysetOrder>,
  after: readonly unknown[] | null,
  limit: number,
) {
  return ormOf(orm)
    .select()
    .from(expenseClaims)
    .where(
      and(
        claimWhere(filter),
        claimConditionWhere(conditions),
        after ? afterKeyset(keyset, after) : undefined,
      ),
    )
    .orderBy(...orderByKeyset(keyset))
    .limit(limit);
}

function submittedKey(row: StoredClaim): [Date, string] {
  return [row.submittedAt, row.id];
}

function paidOnKey(row: StoredClaim): [boolean, string, string] {
  return [row.paidOn === null, row.paidOn ?? "", row.id];
}

function portRecord(claim: StoredClaim): PortRecord {
  const title = claimDisplayTitle(claim.title, claim.submittedAt);
  return {
    id: claim.id,
    title,
    values: {
      title,
      employee: claim.employeeId,
      submitted: dateInLondon(claim.submittedAt),
      status: claim.status,
      paidOn: claim.paidOn,
      paymentMethod: claim.paymentMethod,
      paymentReference: claim.paymentReference,
      total: moneyJson({ minor: claim.totalMinor, currency: claim.totalCurrency }),
    },
  };
}

/** Scope, title search and labels. Field conditions are applied beside this filter. */
function portFilterOf(args: RecordListArgs, readable: ClaimFilter["readable"]): ClaimFilter {
  const filter: ClaimFilter = {
    readable,
    titleContains: args.titleContains ?? null,
    searchWords: args.search?.split(/\s+/).filter(Boolean) ?? [],
    labels: args.labels
      ? {
          recordType: args.labels.recordType,
          anyOf: args.labels.anyOf,
          none: args.labels.none,
          noneOf: args.labels.noneOf,
          mustHaveLabels: args.labels.mustHaveLabels,
          alsoAnyOf: args.labels.alsoAnyOf,
        }
      : null,
  };
  return filter;
}

const CLAIM_FIELDS: FieldDescription[] = [
  { name: "title", label: "Claim", kind: "text", filterable: true, searchable: true },
  { name: "employee", label: "Employee", kind: "person", filterable: true },
  { name: "submitted", label: "Submitted", kind: "date", filterable: true, sortable: true },
  {
    name: "status",
    label: "Status",
    kind: "choice",
    options: [
      { id: "submitted", label: "Submitted", tone: "PENDING" },
      { id: "withdrawn", label: "Withdrawn", tone: "NEUTRAL" },
      { id: "to_pay", label: "To pay", tone: "PENDING" },
      { id: "closed", label: "Closed", tone: "NEUTRAL" },
      { id: "paid", label: "Paid", tone: "POSITIVE" },
    ],
    required: true,
    filterable: true,
  },
  { name: "paidOn", label: "Paid date", kind: "date", filterable: true, sortable: true },
  {
    name: "paymentMethod",
    label: "Payment method",
    kind: "choice",
    options: [
      { id: "bank_transfer", label: "Bank transfer" },
      { id: "payroll", label: "Payroll" },
      { id: "other", label: "Other" },
    ],
    filterable: true,
  },
  { name: "paymentReference", label: "Payment reference", kind: "text" },
  { name: "total", label: "Total", kind: "money", currency: "company" },
];
