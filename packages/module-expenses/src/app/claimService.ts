import { ApplicationError, invalidInput, parseUuid } from "@getbroccoli/sdk";
import {
  type Connection,
  type KeysetRow,
  type PageArgs,
  paginate,
  type Tx,
} from "@getbroccoli/sdk/db";
import { moneyText, type Money } from "@getbroccoli/sdk/money";
import type { FieldChange, HistoryLine } from "@getbroccoli/sdk/records";
import {
  inRecordScope,
  isInRecordScope,
  requireAgentWriteScope,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import {
  CLAIM_SORT_VALUES,
  claimRepository,
  type ClaimSortValues,
  expenseClaims,
  expenseRepository,
  type StoredClaim,
  type StoredExpense,
} from "../db";
import { CLAIM, CLAIM_RECORD_TYPE } from "./claimRecordType";
import { claimFilterOf, type ClaimSelection } from "./claimSelection";
import { toClaimViews, type ClaimView } from "./claimView";
import type { ExpensesDependencies } from "./dependencies";
import { EXPENSE, EXPENSE_RECORD_TYPE, expenseRecordValue, isClaimable } from "./expenseRecordType";
import type { ExpenseCheckService } from "./expenseCheckService";
import { refreshEmployeeMileage, repriceForClaim } from "./mileageReprice";

/** Most expenses one claim takes. */
const MAX_CLAIM_EXPENSES = 100;

/** Most characters of a claim's title. */
const MAX_TITLE_LENGTH = 120;

export type { ClaimView } from "./claimView";

/** An employee's claims: expenses sent together to be approved and paid back, or withdrawn. */
export interface ClaimService {
  /**
   * Submits the caller's not-claimed or rejected expenses as one claim, shared from now on, and
   * asks their manager to approve it. NOT_FOUND for an expense that is not the caller's, CONFLICT
   * for one already in a claim.
   */
  claimExpenses(
    ctx: SecurityContext,
    input: { expenseIds: readonly string[]; title: string | null },
  ): Promise<ClaimView>;
  /**
   * Withdraws a submitted claim and its approval: its expenses go back to not claimed, its total
   * stays.
   */
  withdrawClaim(ctx: SecurityContext, claimId: string): Promise<ClaimView>;
  /** The caller's own claims, newest first. */
  listOwnClaims(ctx: SecurityContext, page: PageArgs): Promise<Connection<ClaimView>>;
  /** The claims the caller may read, newest first, narrowed by the management filters when given. */
  listClaims(ctx: SecurityContext, args: PageArgs & ClaimSelection): Promise<Connection<ClaimView>>;
  /** The claims among these ids the caller may read, their approvers' too, by id. */
  readClaims(ctx: SecurityContext, ids: readonly string[]): Promise<Map<string, ClaimView>>;
  /** A claim's history, newest first, for who may read the claim. */
  readHistory(
    ctx: SecurityContext,
    claimId: string,
    args: PageArgs,
  ): Promise<Connection<HistoryLine>>;
}

export function createClaimService({
  orm,
  transact,
  logger,
  records,
  approvals,
  employees,
  checks,
}: Omit<ExpensesDependencies, "companyCurrency"> & { checks: ExpenseCheckService }): ClaimService {
  const views = (claims: readonly StoredClaim[]) => toClaimViews(orm, claims);
  const claimsPage = (
    page: PageArgs,
    fetch: (query: {
      after: ClaimSortValues | null;
      limit: number;
    }) => Promise<KeysetRow<StoredClaim, ClaimSortValues>[]>,
  ) =>
    paginate(page, {
      order: { field: "SUBMITTED_AT", direction: "DESC" },
      keysetValues: { SUBMITTED_AT: CLAIM_SORT_VALUES },
      fetch,
    }).then(async (connection) => {
      const nodes = await views(connection.edges.map(({ node }) => node));
      return {
        ...connection,
        edges: connection.edges.map((edge, index) => ({ ...edge, node: nodes[index]! })),
      };
    });
  const appendHistory = (
    tx: Tx,
    ctx: SecurityContext,
    {
      kind,
      claimId,
      changes,
    }: { kind: string; claimId: string; changes: Map<string, FieldChange[]> },
  ) =>
    records.trusted(tx).appendHistory(ctx, {
      recordType: EXPENSE_RECORD_TYPE,
      operation: "UPDATED",
      cause: { kind: `expenses.${kind}`, ref: claimId },
      records: [...changes].map(([recordId, fieldChanges]) => ({
        recordId,
        changes: fieldChanges,
      })),
    });
  return {
    readHistory: (ctx, claimId, args) => records.readHistory(ctx, CLAIM_RECORD_TYPE, claimId, args),
    async claimExpenses(caller, input) {
      requireAgentWriteScope(caller);
      const employeeId = ownEmployeeId(caller);
      const ids = claimedIds(input.expenseIds);
      const title = claimTitle(input.title);
      // Receipt hashes use another connection, so they are read before the expenses are locked.
      const prepared = await checks.prepareClaim(caller, employeeId);
      const claim = await transact(async (tx) => {
        const ctx = records.securityForWrite(caller, tx);
        const locked = await lockOwnExpenses(ctx, tx, employeeId, ids);
        const byId = new Map(locked.map((expense) => [expense.id, expense]));
        const expenses = await repriceForClaim(
          tx,
          ids.map((id) => byId.get(id)!),
        );
        await checks.assertClaimable(ctx, tx, expenses, prepared);
        const total = totalOf(expenses);
        const created = await claimRepository(tx).insert({
          employeeId,
          title,
          submittedTotalMinor: total.minor,
          totalMinor: total.minor,
          totalCurrency: total.currency,
        });
        await expenseRepository(tx).markClaimed(
          expenses.map(({ id }) => id),
          created.id,
        );
        await appendHistory(tx, ctx, {
          kind: "claimed",
          claimId: created.id,
          changes: new Map(expenses.map((expense) => [expense.id, claimedChanges(expense)])),
        });
        const employee = (await employees.trusted(tx).read([employeeId])).get(employeeId);
        await approvals.trusted(tx).requestApproval({
          approvalProcessKey: "manager_approval",
          record: { recordType: CLAIM_RECORD_TYPE, recordId: created.id },
          requesterEmployeeId: employeeId,
          title: approvalTitle(`${employee?.firstName} ${employee?.lastName}`, title, ids.length),
          description: `${expensesText(ids.length)} · ${moneyText(total)}. Approve or reject each expense. Approved ones are paid as one claim.`,
          items: expenses
            .toSorted((a, b) => a.spendDate.localeCompare(b.spendDate))
            .map(({ id }) => ({ record: { recordType: EXPENSE_RECORD_TYPE, recordId: id } })),
          requireRejectReason: true,
        });
        return created;
      });
      logger.info({ claimId: claim.id, expenseCount: ids.length }, "Submitted an expense claim");
      return (await views([claim]))[0]!;
    },
    async withdrawClaim(caller, claimId) {
      requireAgentWriteScope(caller);
      const withdrawn = await transact(async (tx) => {
        const ctx = records.securityForWrite(caller, tx);
        const id = parseUuid(claimId);
        const claim = id ? await claimRepository(tx).lock(id) : null;
        if (!claim || !isOwn(ctx, claim)) {
          throw new ApplicationError("NOT_FOUND", "There is no such claim.");
        }
        if (claim.status !== "submitted") {
          throw new ApplicationError("CONFLICT", "This claim is no longer submitted.");
        }
        const employee = (await employees.trusted(tx).read([claim.employeeId])).get(
          claim.employeeId,
        );
        await approvals.trusted(tx).cancelApproval(ctx, {
          record: { recordType: CLAIM_RECORD_TYPE, recordId: claim.id },
          reason: `${employee?.firstName} withdrew this claim.`,
        });
        const released = await expenseRepository(tx).releaseClaim(claim.id);
        const change = { field: "status", oldValue: "submitted", newValue: "not_claimed" };
        await appendHistory(tx, ctx, {
          kind: "withdrawn",
          claimId: claim.id,
          changes: new Map(released.map((expenseId) => [expenseId, [change]])),
        });
        await refreshEmployeeMileage(tx, claim.employeeId);
        return claimRepository(tx).withdraw(claim.id);
      });
      logger.info({ claimId: withdrawn.id }, "Withdrew an expense claim");
      return (await views([withdrawn]))[0]!;
    },
    async listClaims(ctx, { statuses = null, ...selection }) {
      const scope = await ctx.recordScope(CLAIM, "read");
      const {
        first,
        after,
        employeeIds,
        excludedEmployeeIds,
        submittedFrom,
        submittedTo,
        labelIds,
        excludedLabelIds,
        unlabelled,
        labelled,
      } = selection;
      const page = { first, after };
      if (scope === "none") return paginate(page, emptyClaims);
      // A read scope always holds "public", which is not an employee id.
      const readable = inRecordScope(scope, expenseClaims.employeeId);
      const filter = claimFilterOf(
        {
          statuses,
          employeeIds,
          excludedEmployeeIds,
          submittedFrom,
          submittedTo,
          labelIds,
          excludedLabelIds,
          unlabelled,
          labelled,
        },
        readable,
      );
      return claimsPage(page, ({ after: cursor, limit }) =>
        claimRepository(orm).findReadablePage(filter, { after: cursor, limit }),
      );
    },
    async listOwnClaims(ctx, page) {
      const employeeId = ownEmployeeId(ctx);
      return claimsPage(page, ({ after, limit }) =>
        claimRepository(orm).findPage(employeeId, { after, limit }),
      );
    },
    async readClaims(ctx, ids) {
      const claims = await claimRepository(orm).findByIds(ids.flatMap((id) => parseUuid(id) ?? []));
      const scope = await ctx.recordScope(CLAIM, "read");
      const readable = claims.filter(({ employeeId }) => isInRecordScope(scope, employeeId));
      return new Map((await views(readable)).map((view) => [view.id, view]));
    },
  };
}

const emptyClaims = {
  order: { field: "SUBMITTED_AT" as const, direction: "DESC" as const },
  keysetValues: { SUBMITTED_AT: CLAIM_SORT_VALUES },
  fetch: () => [],
};

/** Only its employee withdraws a claim. */
function isOwn(ctx: SecurityContext, claim: StoredClaim): boolean {
  return claim.employeeId === ctx.user?.employeeId;
}

function ownEmployeeId(ctx: SecurityContext): string {
  const employeeId = ctx.user?.employeeId;
  if (!employeeId) throw new ApplicationError("FORBIDDEN", "Only an employee claims expenses.");
  return employeeId;
}

function claimedIds(expenseIds: readonly string[]): string[] {
  const ids = [...new Set(expenseIds)];
  if (ids.length === 0) throw invalidInput([{ field: "expenseIds", code: "required" }]);
  if (ids.length > MAX_CLAIM_EXPENSES)
    throw invalidInput([{ field: "expenseIds", code: "too_many" }]);
  return ids;
}

function claimTitle(title: string | null): string | null {
  const trimmed = title?.trim() || null;
  if ((trimmed?.length ?? 0) > MAX_TITLE_LENGTH) {
    throw invalidInput([{ field: "title", code: "too_long" }]);
  }
  return trimmed;
}

/** The caller's own expenses, locked; NOT_FOUND for any other, CONFLICT for one already claimed. */
async function lockOwnExpenses(
  ctx: SecurityContext,
  tx: Tx,
  employeeId: string,
  ids: readonly string[],
): Promise<StoredExpense[]> {
  const parsed = ids.map((id) => parseUuid(id));
  const expenses = await expenseRepository(tx).lockByIds(parsed.filter((id) => id !== null));
  if (
    parsed.includes(null) ||
    expenses.length !== ids.length ||
    expenses.some((e) => e.employeeId !== employeeId)
  ) {
    throw new ApplicationError("NOT_FOUND", "There is no such expense.");
  }
  if (!expenses.every(isClaimable)) {
    throw new ApplicationError("CONFLICT", "An expense is already in a claim.");
  }
  for (const shared of new Set(expenses.map((expense) => expense.shared))) {
    await ctx.requireInScope(EXPENSE, "update", employeeId, expenseRecordValue(shared));
  }
  return expenses;
}

/** The sum of the expenses' totals; INVALID_INPUT when they are in different currencies. */
function totalOf(expenses: readonly StoredExpense[]): Money {
  const currency = expenses[0]!.totalCurrency;
  if (expenses.some(({ totalCurrency }) => totalCurrency !== currency)) {
    throw invalidInput([{ field: "expenseIds", code: "currencies_differ" }]);
  }
  return { minor: expenses.reduce((sum, { totalMinor }) => sum + totalMinor, 0n), currency };
}

function claimedChanges(expense: StoredExpense): FieldChange[] {
  return [
    { field: "status", oldValue: expense.status, newValue: "submitted" },
    ...(expense.shared === "true"
      ? []
      : [{ field: "shared", oldValue: "false", newValue: "true" }]),
  ];
}

/** The approver's task title: whose claim and what it is for. */
function approvalTitle(name: string, title: string | null, expenseCount: number): string {
  return title ? `${name}'s claim: ${title}` : `${name}'s claim of ${expensesText(expenseCount)}`;
}

function expensesText(count: number): string {
  return `${count} expense${count === 1 ? "" : "s"}`;
}
