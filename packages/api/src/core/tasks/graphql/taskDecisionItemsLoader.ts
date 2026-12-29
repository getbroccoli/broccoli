import DataLoader from "dataloader";
import type { GraphqlContext } from "@getbroccoli/sdk/graphql";

import { perRequest } from "../../graphql";
import type { ReadTaskDecisionItems, TaskDecisionItems, TaskDecisionItemsRead } from "../app";

export interface TaskDecisionItemsLoader {
  (context: GraphqlContext): {
    /** Every row a reader may see. */
    rows: DataLoader<string, TaskDecisionItems | null>;
    /** The stored policy and counts alone, reading no record. */
    policy: DataLoader<string, TaskDecisionItems | null>;
  };
}

/** Shares the same item reads between a task form and its approval in one request. */
export function createTaskDecisionItemsLoader(
  readTaskDecisionItems: ReadTaskDecisionItems,
): TaskDecisionItemsLoader {
  return perRequest((context) => {
    const loaderOf = (read: TaskDecisionItemsRead) =>
      new DataLoader(async (taskIds: readonly string[]) => {
        const found = await readTaskDecisionItems(context.getActor(), taskIds, read);
        return taskIds.map((id) => found.get(id) ?? null);
      });
    return { rows: loaderOf("EVERY_ROW"), policy: loaderOf("POLICY_ONLY") };
  });
}
