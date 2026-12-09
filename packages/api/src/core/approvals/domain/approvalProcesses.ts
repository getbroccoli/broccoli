import { MANAGER_APPROVAL, OWNER_APPROVAL } from "@getbroccoli/sdk/approvals";

/** The processes a feature may name for an approval; approvals seeds each of them. */
export const APPROVAL_PROCESS_KEYS: readonly string[] = [MANAGER_APPROVAL, OWNER_APPROVAL];
