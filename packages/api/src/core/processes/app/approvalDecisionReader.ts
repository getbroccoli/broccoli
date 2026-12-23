import { parseUuid } from "@getbroccoli/sdk";
import type { Transact, Tx } from "@getbroccoli/sdk/db";
import type { RecordType } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type {
  ReadTaskDecisionItems,
  TaskDecisionItemRow,
  TaskDecisionItems,
  TaskDecisionItemsRead,
} from "../../tasks";
import {
  processRepository,
  runItemRepository,
  runStepRepository,
  type RunItemRow,
  type StepItemResultRow,
} from "../db";
import { approvalRequiresRejectReason } from "../domain";
import type { ReadTaskApprovalRecords, TaskApprovalRecord, TaskApprovalRecordView } from "../ports";

/** Reads the live item rows of these tasks as `ctx` may see them, by task id. */
export async function readTaskDecisionItemsOf(
  transact: Transact,
  ctx: SecurityContext,
  taskIds: readonly string[],
  readTaskApprovalRecords: ReadTaskApprovalRecords,
  read: TaskDecisionItemsRead = "EVERY_ROW",
): ReturnType<ReadTaskDecisionItems> {
  const ids = taskIds.flatMap((taskId) => parseUuid(taskId) ?? []);
  if (ids.length === 0) return new Map<string, TaskDecisionItems>();
  const sources = await transact((tx) => readItemsSource(tx, ids));
  const email = read === "REJECTED_TITLES_FOR_EMAIL";
  const requested = [...sources.values()].flatMap(({ items, outcomes }) => {
    if (read === "POLICY_ONLY") return [];
    return email
      ? items.filter(({ position }) => outcomes.get(position)?.code === "rejected")
      : items;
  });
  const records = await readRecords(
    ctx,
    requested,
    readTaskApprovalRecords,
    email ? "TITLE_ONLY" : "ITEM",
  );
  return new Map(
    [...sources].map(([taskId, source]) => [
      taskId,
      read === "POLICY_ONLY"
        ? { ...rowsOf(source, records), items: [] }
        : rowsOf(source, records, email),
    ]),
  );
}

interface ItemsSource {
  items: RunItemRow[];
  outcomes: Map<number, StepItemResultRow>;
  requireRejectReason: boolean;
}

async function readItemsSource(tx: Tx, ids: readonly string[]): Promise<Map<string, ItemsSource>> {
  const steps = await runStepRepository(tx).findStepsByTaskIds(ids);
  const runIds = [...new Set(steps.map(({ runId }) => runId))];
  const runs = new Map(
    (await processRepository(tx).findRunsByIds(runIds)).map((run) => [run.id, run]),
  );
  const items = await runItemRepository(tx).findItems(runIds);
  const results = await runItemRepository(tx).findResultsForRuns(runIds);
  return new Map<string, ItemsSource>(
    steps.flatMap(({ taskId, runId, stepKey }) =>
      taskId
        ? [
            [
              taskId,
              {
                items: items.get(runId) ?? [],
                requireRejectReason: approvalRequiresRejectReason(
                  runs.get(runId)?.triggerEvent ?? null,
                ),
                outcomes: new Map(
                  (results.get(runId) ?? [])
                    .filter((outcome) => outcome.stepKey === stepKey)
                    .map((outcome) => [outcome.position, outcome]),
                ),
              },
            ] as const,
          ]
        : [],
    ),
  );
}

async function readRecords(
  ctx: SecurityContext,
  items: ItemsSource["items"],
  readTaskApprovalRecords: ReadTaskApprovalRecords,
  view: TaskApprovalRecordView,
): Promise<Map<RecordType, Map<string, TaskApprovalRecord>>> {
  const wanted = new Map<RecordType, Set<string>>();
  for (const { recordType, recordId } of items) {
    const ids = wanted.get(recordType as RecordType) ?? new Set<string>();
    ids.add(recordId);
    wanted.set(recordType as RecordType, ids);
  }
  const records = new Map<RecordType, Map<string, TaskApprovalRecord>>();
  for (const [recordType, ids] of wanted) {
    records.set(recordType, await readTaskApprovalRecords(ctx, recordType, [...ids], view));
  }
  return records;
}

function rowsOf(
  { items, outcomes, requireRejectReason }: ItemsSource,
  records: Map<RecordType, Map<string, TaskApprovalRecord>>,
  email?: boolean,
): TaskDecisionItems {
  const rows = items.flatMap((item): TaskDecisionItemRow[] => {
    const record = records.get(item.recordType as RecordType)?.get(item.recordId);
    const outcome = outcomes.get(item.position);
    if (email && (!record || outcome?.code !== "rejected")) return [];
    return record
      ? [
          {
            position: item.position,
            readable: true,
            title: record.title ?? null,
            recordType: record.recordType,
            recordId: record.recordId,
            descriptionMarkdown: record.descriptionMarkdown,
            openPage: record.openPage ?? null,
            code: outcome?.code ?? null,
            comment: outcome?.comment ?? null,
            notes: [...(record.notes ?? [])],
          },
        ]
      : [
          {
            position: item.position,
            readable: false,
            title: null,
            recordType: null,
            recordId: null,
            descriptionMarkdown: null,
            openPage: null,
            code: null,
            comment: null,
            notes: [],
          },
        ];
  });
  return {
    items: rows,
    requireRejectReason,
    approvedCount: [...outcomes.values()].filter(({ code }) => code === "approved").length,
    totalCount: items.length,
  };
}
