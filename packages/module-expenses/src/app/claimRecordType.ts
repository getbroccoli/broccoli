import { parseUuid } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";

import { claimRepository } from "../db";
import { claimPort } from "./claimPort";

/** Claims' permission object; a claim's subject is its employee. */
export const CLAIM = "expenses.claim";

/** The record type claims are registered under, so an approval can run on one. */
export const CLAIM_RECORD_TYPE = "expenses.Claim";

/**
 * Claims as records: who may read them, their history, and the approval that decides their
 * expenses, about the claim's employee. No field is edited through core.
 */
export function claimRecordType(orm: Orm): RecordTypeRegistration {
  const employeesOf = async (db: Orm | Tx, ids: readonly string[]) =>
    new Map(
      (await claimRepository(db).findByIds(ids.flatMap((id) => parseUuid(id) ?? []))).map(
        ({ id, employeeId }) => [id, employeeId],
      ),
    );
  return {
    graphqlType: "ExpenseClaim",
    canonicalId: parseUuid,
    loadRecords: async (ids) =>
      new Map((await claimRepository(orm).findByIds(ids)).map((row) => [row.id, row])),
    subjectsOf: (ids, tx) => employeesOf(tx ?? orm, ids),
    permissions: { object: CLAIM, editableFields: [] },
    labels: true,
    port: claimPort(orm),
    processes: { readSubjects: (tx, ids) => employeesOf(tx, ids) },
  };
}
