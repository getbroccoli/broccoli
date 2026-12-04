import type { Logger } from "@broccoli/sdk";
import type { Transact } from "@broccoli/sdk/db";
import type { HistoryLine } from "@broccoli/sdk/records";
import type { SecurityContext } from "@broccoli/sdk/security";

import type { CustomFields, CustomFieldValueInput } from "../../customFields";
import type { Task } from "../domain";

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

export function createTaskFieldsService(_dependencies: {
  transact: Transact;
  logger: Logger;
  customFields: CustomFields;
}): TaskFieldsService {
  return {
    updateFields: () => Promise.reject(new Error("Not implemented")),
  };
}
