import type { Logger } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import type { ActionStep, ProcessRunFields, RegisteredActions } from "../domain";

/**
 * Runs the actions of these completed steps in order, as Broccoli. A failure is logged with its
 * step and rethrown, so the transaction that completed them rolls back.
 */
export async function runActions(
  { actions, logger }: { actions: RegisteredActions; logger: Logger },
  tx: Tx,
  run: ProcessRunFields,
  steps: readonly ActionStep[],
): Promise<void> {
  for (const { key, action } of steps) {
    try {
      const system = PrincipalSecurityContext.system();
      await actions[action.name]!.run(system, tx, {
        run,
        step: { key },
        params: action.params,
        author: system,
        cause: { kind: "PROCESS_RUN", ref: run.id },
      });
    } catch (error) {
      const kind = (error as Error | undefined)?.constructor?.name;
      logger.error(
        { runId: run.id, stepKey: key, action: action.name, kind },
        "Process action failed, so its transaction rolls back",
      );
      throw error;
    }
  }
}
