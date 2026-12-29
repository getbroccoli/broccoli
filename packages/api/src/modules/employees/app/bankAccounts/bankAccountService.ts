import type { Logger } from "@getbroccoli/sdk";
import { parseUuid } from "@getbroccoli/sdk";
import type { Orm, Transact, Tx } from "@getbroccoli/sdk/db";
import { type Employee, employeeNotFound } from "@getbroccoli/sdk/employees";
import type { JobHandlers, JobQueue } from "@getbroccoli/sdk/jobs";
import type { HistoryLine } from "@getbroccoli/sdk/records";
import {
  isInRecordScope,
  PrincipalSecurityContext,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import type { MailSettingsService } from "../../../../core/instance";
import { createRecordHistoryService } from "../../../../core/records";
import { bankAccountRepository, employeeRepository, type StoredBankAccount } from "../../db";
import { type BankAccountInput, parseBankAccount } from "../../domain";
import { readableResult } from "../readableResult";
import { emailBankDetailsChangedJob } from "./emailBankDetailsChangedJob";

/** A person's saved bank details as a reader sees them. */
export interface SavedBankAccount {
  accountName: string;
  sortCode: string;
  accountNumber: string;
  rollNumber: string | null;
  changedAt: Date;
}

/** A person's bank details as far as the caller may see and change them. */
export interface BankDetails {
  /** Null when none are saved. */
  account: SavedBankAccount | null;
  canChange: boolean;
}

/** People's UK bank details: read by those whose grants reach them, changed with an email each time. */
export interface BankAccountService {
  /** The bank details of the people among these ids the caller may read, by employee id. */
  readBankDetails(
    ctx: SecurityContext,
    employeeIds: readonly string[],
  ): Promise<Map<string, BankDetails>>;
  /**
   * Saves or, given null, removes the person's bank details, records the change in their history
   * and emails them; removing details never saved changes nothing. Refused while acting as someone.
   */
  setBankAccount(
    ctx: SecurityContext,
    input: { id: string; account: BankAccountInput | null },
  ): Promise<{ employee: Employee | null; historyLine: HistoryLine | null }>;
  jobs: JobHandlers;
}

const recordHistory = createRecordHistoryService();

export function createBankAccountService({
  orm,
  transact,
  logger,
  jobs,
  mailSettings,
  readCompany,
}: {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  jobs: JobQueue;
  mailSettings: MailSettingsService;
  /** The company, whose name the email is sent from. */
  readCompany: (ctx: SecurityContext) => Promise<{ name: string | null }>;
}): BankAccountService {
  // The email job runs without a user.
  const system = PrincipalSecurityContext.system();
  return {
    readBankDetails: async (ctx, employeeIds) => {
      const readScope = await ctx.recordScope("bank_account", "read");
      const readable = employeeIds.filter((id) => isInRecordScope(readScope, id));
      if (readable.length === 0) return new Map();
      const [updateScope, accounts] = await Promise.all([
        ctx.recordScope("bank_account", "update"),
        bankAccountRepository(orm).findByEmployeeIds(readable),
      ]);
      return new Map(
        readable.map((id) => {
          const stored = accounts.get(id);
          const account = stored ? savedAccount(stored) : null;
          return [id, { account, canChange: isInRecordScope(updateScope, id) }];
        }),
      );
    },

    setBankAccount: async (ctx, { id, account }) => {
      // The email names the changer, so it must be the signed-in user.
      ctx.requireOwnIdentity();
      const employeeId = parseUuid(id) ?? refuseEmployeeId(ctx);
      await ctx.requireInScope("bank_account", "update", employeeId);
      const parsed = account && parseBankAccount(account);
      const changedAt = new Date();
      const changedByEmployeeId = ctx.user?.employeeId ?? null;
      const { employee, historyLine } = await transact(async (tx) => {
        const employee = await employeeRepository(tx).findById(employeeId);
        if (!employee) throw employeeNotFound();
        const row = parsed && { employeeId, ...parsed, changedAt, changedByEmployeeId };
        const changed = await saveOrRemove(tx, employeeId, row);
        if (!changed) return { employee, historyLine: null };
        const historyLine = await appendChange(ctx, tx, employeeId);
        await jobs.send(tx, "employees.emailBankDetailsChanged", {
          employeeId,
          historyId: historyLine.id,
          changedByEmployeeId,
          changedAt: changedAt.toISOString(),
          removed: parsed === null,
        });
        return { employee, historyLine };
      });
      if (historyLine) {
        logger.info(
          { employeeId, historyId: historyLine.id, removed: parsed === null },
          "Bank details changed",
        );
      }
      return readableResult(ctx, employee, historyLine);
    },

    jobs: emailBankDetailsChangedJob({
      orm,
      logger,
      readMailer: () => mailSettings.readMailer(system),
      readCompanyName: async () => (await readCompany(system)).name ?? "",
    }),
  };
}

/** Saves the details, or removes them given null; false when there were none to remove. */
async function saveOrRemove(
  tx: Tx,
  employeeId: string,
  row: StoredBankAccount | null,
): Promise<boolean> {
  const accounts = bankAccountRepository(tx);
  if (!row) return accounts.delete(employeeId);
  await accounts.upsert(row);
  return true;
}

function savedAccount({
  accountName,
  sortCode,
  accountNumber,
  rollNumber,
  changedAt,
}: StoredBankAccount): SavedBankAccount {
  return { accountName, sortCode, accountNumber, rollNumber, changedAt };
}

/** The line names the change without its values, which history readers such as managers must not see. */
async function appendChange(
  ctx: SecurityContext,
  tx: Tx,
  employeeId: string,
): Promise<HistoryLine> {
  const [line] = await recordHistory.append(ctx, tx, {
    recordType: "employee",
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
    records: [
      { recordId: employeeId, changes: [{ field: "bankDetails", oldValue: null, newValue: null }] },
    ],
  });
  return line!;
}

/** Never returns: refuses an id that is no uuid, after the caller may change everyone's details. */
function refuseEmployeeId(ctx: SecurityContext): never {
  ctx.requireEveryRecord("bank_account", "update");
  throw employeeNotFound();
}
