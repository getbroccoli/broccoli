import { MANAGER_APPROVAL, OWNER_APPROVAL } from "@getbroccoli/sdk/approvals";

/** The built-in approval processes; only these runs are approvals. */
export const APPROVAL_PROCESS_KEYS: readonly string[] = [MANAGER_APPROVAL, OWNER_APPROVAL];

/** The step key every built-in approval process gives its deciding step. */
export const APPROVAL_DECIDE_STEP = "decide";

/** Whether a process is a built-in approval process. */
export function isBuiltInApprovalProcess(processKey: string, builtIn: boolean): boolean {
  return builtIn && APPROVAL_PROCESS_KEYS.includes(processKey);
}

/** Whether a step is the deciding step of a built-in approval run. */
export function isApprovalDecideStep(
  processKey: string,
  builtIn: boolean,
  stepKey: string,
): boolean {
  return isBuiltInApprovalProcess(processKey, builtIn) && stepKey === APPROVAL_DECIDE_STEP;
}
