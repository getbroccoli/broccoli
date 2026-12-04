import type { Tx } from "@broccoli/sdk/db";
import type { RecordType, RecordTypeRegistry } from "@broccoli/sdk/records";

import { manualRunRepository } from "../db";
import type { CheckedManualProcess } from "../domain";

// What a module process's stored run names: its stored process, and its subject.

/** The stored process and version of the process's declaration, stored first if new. */
export function retainDefinition(tx: Tx, process: CheckedManualProcess) {
  return manualRunRepository(tx).retainDefinition({
    key: `${process.moduleId}/${process.key}`,
    name: process.menu?.label ?? process.key,
    definition: process.declaration,
  });
}

/** A record as a run's subject, with the employee it is about when its type tells processes. */
export async function subjectOf(
  { recordTypes }: { recordTypes: () => RecordTypeRegistry },
  tx: Tx,
  record: { recordType: string; recordId: string },
) {
  const capabilities = recordTypes()[record.recordType as RecordType]?.processes;
  const subjects = await capabilities?.readSubjects(tx, [record.recordId]);
  return { ...record, subjectEmployeeId: subjects?.get(record.recordId) ?? null };
}
