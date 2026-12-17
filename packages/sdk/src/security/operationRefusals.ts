import type { Operation } from "./permissions";

export const OPERATION_REFUSALS: Partial<Record<Operation, string>> = {
  MANAGE_WORKSPACE: "Only admins can do this.",
  MANAGE_PERMISSIONS: "Only admins can do this.",
  RESET_WORKSPACE: "Only the owner can do this.",
  DEVELOP_MODULES: "Only the owner can develop modules.",
  MANAGE_MODULE_OPTIONS: "Only admins can do this.",
  MANAGE_LABELS: "Only admins can do this.",
  APPROVE_FOR_OTHERS: "You don't have permission to approve for others.",
  TURN_MODULES_ON_AND_OFF: "Only admins can do this.",
};

export const NOT_ALLOWED = "You are not allowed to do this.";
