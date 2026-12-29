import type { Logger } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";
import type { HistoryLine } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { CustomFields, CustomFieldValueInput } from "../../customFields";
import { createRecordHistoryService, parseChangeReason } from "../../records";
import { taskRepository } from "../db";
import type { Task } from "../domain";
import { DIRECT_EDIT } from "./createTasks";
import { lockVisible } from "./taskCompletion";

/** A task's custom field values, which its assignee and the person who asked change while it is to do. */
export interface TaskFieldsService {
  /**
   * Sets the values sent on a task to do, with one history line for those that changed and none
   * when nothing did. Refuses with NOT_FOUND a task the caller neither holds nor asked for, with
   * CONFLICT a done or cancelled one, and with INVALID_INPUT, naming each field, a value custom
   * fields refuse.
   */
  updateFields(
    ctx: SecurityContext,
    input: { id: string; fields: readonly CustomFieldValueInput[]; changeReason?: string | null },
  ): Promise<{ task: Task; historyLine: HistoryLine | null }>;
}

export function createTaskFieldsService({
  transact,
  logger,
  customFields,
}: {
  transact: Transact;
  logger: Logger;
  customFields: CustomFields;
}): TaskFieldsService {
  return {
    async updateFields(ctx, { id, fields, changeReason }) {
      const reason = parseChangeReason(changeReason);
      const updated = await transact(async (tx) => {
        // Locked before the status is checked, so a task done meanwhile refuses the change.
        const { task } = await lockVisible(ctx, tx, id);
        task.refuseClosed();
        const tasks = taskRepository(tx);
        const [stored] = await tasks.findWithFieldValues([task.id]);
        const { values, changes } = await customFields.change(ctx, tx, {
          recordType: "task",
          current: stored!.fields,
          sent: fields,
        });
        if (changes.length === 0) return { task, historyLine: null };
        const [line] = await history.append(ctx, tx, {
          recordType: "task",
          operation: "UPDATED",
          cause: DIRECT_EDIT,
          reason,
          records: [{ recordId: task.id, changes }],
        });
        return { task: await tasks.saveFieldValues(task.id, values), historyLine: line! };
      });
      if (updated.historyLine) {
        logger.info(
          {
            taskId: updated.task.id,
            fieldIds: updated.historyLine.changes.map(({ field }) => field),
            historyLineId: updated.historyLine.id,
          },
          "Task custom fields updated",
        );
      }
      return updated;
    },
  };
}

const history = createRecordHistoryService();
