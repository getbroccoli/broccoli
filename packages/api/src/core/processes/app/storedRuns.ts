import type { Tx } from "@getbroccoli/sdk/db";
import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { manualRunRepository } from "../db";
import { bindingsOf, type CheckedManualProcess, type PlannedChange } from "../domain";

// What a module process's stored run names: its stored process, and its subject.

/** The stored process and version of the process's declaration, stored first if new. */
export function retainDefinition(tx: Tx, process: CheckedManualProcess) {
  return manualRunRepository(tx).retainDefinition({
    key: `${process.moduleId}/${process.key}`,
    name: process.menu?.label ?? process.key,
    definition: process.declaration,
    valueBindings: bindingsOf(process.steps),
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

/**
 * Processes first, as a workspace reset takes them before tasks and employments: an answered task's
 * own; and, when actions run, the event-started ones, whose runs the actions' events move in this
 * transaction after the employments it holds, with its own on a first save, which may lock it to
 * keep a new version. Actions' saves take turns on those; others share.
 */
export async function holdProcesses(
  processes: readonly CheckedManualProcess[],
  tx: Tx,
  process: CheckedManualProcess,
  change: PlannedChange,
): Promise<void> {
  const key = `${process.moduleId}/${process.key}`;
  if (change.actions.length === 0) {
    await manualRunRepository(tx).holdProcesses(change.answeredTaskId ? [key] : [], "share");
    return;
  }
  const own = change.answeredTaskId || !change.stored ? [key] : [];
  await holdEventProcesses(processes, tx, own);
}

/**
 * The event-started processes, with these others, before the employments, as actions' events move
 * their runs later in the transaction; actions' saves and event starts take turns on them.
 */
export async function holdEventProcesses(
  processes: readonly CheckedManualProcess[],
  tx: Tx,
  others: readonly string[] = [],
): Promise<void> {
  const started = processes.filter(({ eventTrigger }) => eventTrigger);
  const keys = [...others, ...started.map(({ moduleId, key }) => `${moduleId}/${key}`)];
  await manualRunRepository(tx).holdProcesses(keys, "no key update");
}
