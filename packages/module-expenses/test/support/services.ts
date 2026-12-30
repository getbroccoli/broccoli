import { randomUUID } from "node:crypto";

import type { BankAccounts } from "@getbroccoli/sdk/bankAccounts";
import type { Orm } from "@getbroccoli/sdk/db";
import { parseCalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type { DrivingDistances } from "@getbroccoli/sdk/drivingDistances";
import type { PublishedEvent } from "@getbroccoli/sdk/events";
import type { Files } from "@getbroccoli/sdk/files";
import type { Notice, Notifications } from "@getbroccoli/sdk/notifications";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import {
  approvalService,
  createExchangeRatesService,
  createLogger,
  createRecordPortService,
  customFieldsService,
  employeeRecordType,
  employeesHandle,
  processService,
  readableChanges,
  recordCustomFields,
  recordExportDependencies,
  recordsHandle,
  registeredProfiles,
  signedIn,
  taskService,
  transactWithApprovals,
  type TestSeed,
  withLabels,
} from "@getbroccoli/api/testing";

import {
  accountingExports,
  CLAIM_RECORD_TYPE,
  createCategoryService,
  createClaimService,
  createExpenseCheckService,
  createExpenseService,
  createExpensesHandle,
  createExportSettingsService,
  createOwnTotalsService,
  createPayoutService,
  createSettingsService,
  EXPENSE,
  EXPENSE_RECORD_TYPE,
  expensesRecordTypes,
  createSameReceiptService,
  finishBeforeCommit,
  paymentExports,
  PERSON_FIELDS,
} from "../../src/app";

const noBankAccounts: BankAccounts = { read: () => Promise.resolve(new Map()) };

const noDrivingDistances: DrivingDistances = {
  available: () => Promise.resolve(false),
  between: () => Promise.resolve({ status: "unavailable" }),
};

const noReceiptReading: Files = {
  readReceipt: () => Promise.resolve(false),
  receiptReadingAvailable: () => Promise.resolve(false),
};

/**
 * The expenses services on `orm`, in a GBP company unless told another currency, with the expense,
 * claim and employee record types registered and claims finished by their approval before the
 * commit, as in the server.
 */
export function expensesServices(
  orm: Orm,
  bankAccounts: BankAccounts = noBankAccounts,
  { files = noReceiptReading, currency = "GBP" }: { files?: Files; currency?: string } = {},
) {
  const notices: Notice[] = [];
  const published: PublishedEvent[] = [];
  const notifications: Notifications = {
    trusted: () => ({
      notify: (notice) => {
        notices.push(notice);
        return Promise.resolve("queued" as const);
      },
    }),
    forPageAction: () => ({
      notify: () => Promise.reject(new Error("Expenses does not send page mail.")),
    }),
  };
  const recordTypes = { ...expensesRecordTypes(orm), employee: employeeRecordType(orm) };
  const today = todayInLondon;
  const transact = transactWithApprovals(orm, { today, recordTypes }, (tx, events) => {
    published.push(...events);
    return finishBeforeCommit(deps)(tx, events);
  });
  const processes = processService(orm, { today, transact, recordTypes });
  const tasks = taskService(orm, {
    transact,
    recordTypes,
    decideApproval: (ctx, tx, input) => processes.decideApproval(ctx, tx, input),
  });
  const customFields = customFieldsService(orm, [{ id: "expenses", fields: PERSON_FIELDS }]);
  const deps = {
    orm,
    tasks,
    transact,
    logger: createLogger("silent"),
    records: {
      ...recordsHandle(orm, recordTypes),
      ...recordCustomFields(() => customFields),
    },
    companyCurrency: { read: () => Promise.resolve(currency) },
    approvals: approvalService(orm, { today, transact, recordTypes }),
    employees: employeesHandle(orm),
    bankAccounts,
    notifications,
    files,
    drivingDistances: noDrivingDistances,
    exchangeRates: createExchangeRatesService({
      orm,
      logger: createLogger("silent"),
      fetchDailyRates: () => Promise.resolve(null),
    }),
  };
  const sameReceipts = createSameReceiptService(deps);
  const checks = createExpenseCheckService({
    ...deps,
    sameReceipts,
    today: () => parseCalendarDate("2026-12-18")!,
  });
  const expenseType = recordTypes[EXPENSE_RECORD_TYPE];
  if (expenseType) {
    recordTypes[EXPENSE_RECORD_TYPE] = {
      ...expenseType,
      approvalNotes: (ctx, ids) => checks.approvalNotes(ctx, ids),
    };
  }
  const claims = createClaimService({ ...deps, checks });
  return {
    transact,
    records: deps.records,
    exchangeRates: deps.exchangeRates,
    settings: createSettingsService(deps),
    exportSettings: createExportSettingsService(deps),
    checks,
    sameReceipts,
    categories: createCategoryService(deps),
    expenses: createExpenseService(deps),
    claims,
    recordExports: { ...accountingExports(deps), ...paymentExports(deps) },
    claimLines: createExpensesHandle(deps),
    customFields,
    payouts: createPayoutService(deps),
    notices,
    published,
    tasks,
    totals: createOwnTotalsService({ ...deps, today: () => parseCalendarDate("2026-12-18")! }),
  };
}

/**
 * What the caller's open lists are told to read again after `act`, as "CREATED expenses.Claim",
 * each once however many events said so.
 */
export async function heardDuring(
  orm: Orm,
  { published }: ReturnType<typeof expensesServices>,
  ctx: SecurityContext,
  act: () => Promise<unknown>,
) {
  const before = published.length;
  await act();
  const changes = published
    .slice(before)
    .flatMap((event) => (event.type === "records.changed" ? [event.payload] : []));
  const readable = await readableChanges(ctx, expensesRecordTypes(orm), changes);
  return [
    ...new Set(readable.map(({ operation, recordType }) => `${operation} ${recordType}`)),
  ].sort();
}

/** Core's record lists and exports over the module's record types, as the app's own list reads them. */
export function recordPorts(orm: Orm) {
  const recordTypes = withLabels(expensesRecordTypes(orm), orm);
  return createRecordPortService(recordTypes, recordExportDependencies(orm, recordTypes));
}

/** The titles a list ordered by `field` shows, read one record at a time. */
export async function titlesPageByPage(
  ports: ReturnType<typeof recordPorts>,
  ctx: SecurityContext,
  recordType: typeof EXPENSE_RECORD_TYPE | typeof CLAIM_RECORD_TYPE,
  /** The field to sort by, the last value first; without one, the type's own order. */
  field?: string,
) {
  const titles: string[] = [];
  let after: string | null = null;
  do {
    const page = await ports.listRecords(ctx, recordType, {
      first: 1,
      after,
      order: field ? { field, direction: "DESC" } : undefined,
    });
    titles.push(...page.edges.map(({ node }) => node.title));
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return titles;
}

/**
 * A new employee with a login, signed in with the everyday profile, which carries the expenses
 * grants; with nobody else to approve, they decide their own claims.
 */
export async function expensesEmployee(
  orm: Orm,
  seed: TestSeed,
  name: { firstName?: string; lastName?: string } = {},
) {
  const login = await seed.user({ email: `${randomUUID()}@example.com` });
  const { id } = await seed.employee({ ...name, userId: login.id });
  return {
    id,
    ctx: signedIn(orm, {
      employeeId: id,
      profiles: ["EMPLOYEE"],
      definitions: registeredProfiles(),
    }),
  };
}

/** The employee signed in with a profile that only reads their expenses. */
export function readsOwnExpenses(orm: Orm, employeeId: string) {
  const onlyRecords = { shared: ["false"] };
  return signedIn(orm, {
    employeeId,
    grants: [{ key: "read.own", object: EXPENSE, scope: "self", actions: ["read"], onlyRecords }],
  });
}

/** Lena, or whoever is named, who holds Finance as well as the everyday profile. */
export async function financeEmployee(
  orm: Orm,
  seed: TestSeed,
  name: { firstName: string; lastName: string } = { firstName: "Lena", lastName: "Fischer" },
) {
  const profiles = ["EMPLOYEE", "expenses.FINANCE"] as const;
  const login = await seed.user({
    email: `${randomUUID()}@example.com`,
    permissionProfiles: [...profiles],
  });
  const { id } = await seed.employee({ ...name, userId: login.id });
  return {
    id,
    ctx: signedIn(orm, { employeeId: id, profiles, definitions: registeredProfiles() }),
  };
}

/**
 * An employee and their connected agent. The agent's user id is the one `signedIn` uses, so an
 * upload link finds the connection.
 */
export async function expensesAgent(
  orm: Orm,
  seed: TestSeed,
  scopes: readonly string[] = ["broccoli:read", "broccoli:write"],
) {
  const person = await expensesEmployee(orm, seed, { firstName: "Aisha", lastName: "Begum" });
  const { connectionId } = await seed.agentConnection({
    userId: `test-${person.id}`,
    scopes: [...scopes],
  });
  return {
    id: person.id,
    person: person.ctx,
    agent: signedIn(orm, {
      employeeId: person.id,
      profiles: ["EMPLOYEE"],
      definitions: registeredProfiles(),
      agentConnection: { id: connectionId, scopes },
    }),
  };
}

/** Aisha and her line manager Rachel, both with the everyday profile. */
export async function expensesTeam(orm: Orm, seed: TestSeed) {
  const employee = await expensesEmployee(orm, seed, { firstName: "Aisha", lastName: "Begum" });
  const manager = await expensesEmployee(orm, seed, { firstName: "Rachel", lastName: "Doyle" });
  await seed.manager(employee.id, manager.id);
  return { employee, manager };
}
