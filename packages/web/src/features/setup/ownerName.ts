import type { SetupOwnerNameInput } from "@/__generated__/graphql";

/** Whether the owner filled in both parts of their name. */
export function ownerNameComplete(value: SetupOwnerNameInput): boolean {
  return value.firstName.trim() !== "" && value.lastName.trim() !== "";
}
