import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import { dateInLondon } from "@getbroccoli/sdk/dates";
import { moneyJson } from "@getbroccoli/sdk/money";
import {
  countRecordGroups,
  countRecords,
  type FieldDescription,
  listRecords,
  type PortRecord,
  type RecordListSource,
  type RecordPort,
} from "@getbroccoli/sdk/records";
import { isInRecordScope } from "@getbroccoli/sdk/security";

import {
  claimApproverSql,
  claimRepository,
  claimSubmittedDaySql,
  claimTitleSql,
  expenseClaims,
  type StoredClaim,
} from "../db";
import { claimDisplayTitle } from "../domain";
import { CLAIM } from "./claimRecordType";

/** Claims as a record list, which the claims screens draw and core exports one row per claim. */
export function claimPort(orm: Orm): RecordPort {
  const source: RecordListSource<typeof expenseClaims> = {
    db: orm,
    table: expenseClaims,
    id: expenseClaims.id,
    title: claimTitleSql(),
    titleField: "title",
    scope: { object: CLAIM, subject: expenseClaims.employeeId },
    fields: [...CLAIM_FIELDS, SUBMITTED_AT],
    columns: {
      employee: expenseClaims.employeeId,
      status: expenseClaims.status,
      paidOn: expenseClaims.paidOn,
      paymentMethod: expenseClaims.paymentMethod,
      [SUBMITTED_AT.name]: expenseClaims.submittedAt,
    },
    money: { total: { minor: expenseClaims.totalMinor, currency: expenseClaims.totalCurrency } },
    expressions: {
      title: claimTitleSql(),
      approver: claimApproverSql(),
      submitted: claimSubmittedDaySql(),
    },
    toRecord: claimRecord,
  };
  return {
    label: "Claim",
    labelPlural: "Claims",
    title: "title",
    fields: CLAIM_FIELDS,
    list: async (ctx, { order = NEWEST_FIRST, ...args }) => {
      const page = await listRecords(ctx, { ...args, order }, source);
      const approvals = await claimRepository(orm).approvalsOf(
        page.edges.map(({ node }) => node.id),
      );
      return {
        ...page,
        edges: page.edges.map(({ cursor, node }) => ({
          cursor,
          node: withApprover(node, approvals.get(node.id)?.employeeId),
        })),
      };
    },
    count: (ctx, args) => countRecords(ctx, args, source),
    groups: (ctx, args) => countRecordGroups(ctx, args, source),
    read: async (ctx, ids, tx) => {
      const scope = await ctx.recordScope(CLAIM, "read");
      if (scope === "none") return new Map();
      const repository = claimRepository(tx ?? orm);
      const found = await repository.findByIds(ids.flatMap((id) => parseUuid(id) ?? []));
      const readable = found.filter(({ employeeId }) => isInRecordScope(scope, employeeId));
      const approvals = await repository.approvalsOf(readable.map(({ id }) => id));
      return new Map(
        readable.map((claim) => [
          claim.id,
          withApprover(
            claimRecord(claim, claimDisplayTitle(claim.title, claim.submittedAt)),
            approvals.get(claim.id)?.employeeId,
          ),
        ]),
      );
    },
  };
}

/** Only for the order: `submitted` holds a day, so the claims of one day would sort by title. */
const SUBMITTED_AT: FieldDescription = {
  name: "submittedAt",
  label: "Submitted at",
  kind: "datetime",
  sortable: true,
};

const NEWEST_FIRST = { field: SUBMITTED_AT.name, direction: "DESC" } as const;

/** A row as its record, without who approved it, which its expenses hold. */
function claimRecord(claim: StoredClaim, title: string): PortRecord {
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

function withApprover(record: PortRecord, approver: string | null = null): PortRecord {
  return { ...record, values: { ...record.values, approver } };
}

const CLAIM_FIELDS: FieldDescription[] = [
  {
    name: "title",
    label: "Claim",
    kind: "text",
    filterable: true,
    searchable: true,
    sortable: true,
  },
  { name: "employee", label: "Employee", kind: "person", filterable: true, groupable: true },
  { name: "approver", label: "Approved by", kind: "person", filterable: true },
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
    sortable: true,
    groupable: true,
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
    groupable: true,
  },
  { name: "paymentReference", label: "Payment reference", kind: "text" },
  { name: "total", label: "Total", kind: "money", currency: "company", sortable: true },
];
