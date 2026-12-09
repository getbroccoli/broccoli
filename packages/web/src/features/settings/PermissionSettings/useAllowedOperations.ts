import { useState } from "react";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";

import type { PermissionProfile } from "../cache";
import {
  offeredOperations,
  operationInputsOf,
  resetOperation,
  toggleOperation,
} from "./profileDraft";

type OperationEntry = PermissionSettingsQuery["permissionProfiles"]["operations"][number];

/**
 * The editor's Allowed draft: the offered operations the profile has stored, the operations to save
 * once they change, and the two edits, each telling `onEdit` the profile changed.
 */
export function useAllowedOperations(
  profile: PermissionProfile | null,
  operations: readonly OperationEntry[],
  onEdit: () => void,
) {
  const saved = offeredOperations(
    profile,
    operations.map(({ key }) => key),
  );
  const [allowed, setAllowed] = useState(saved);
  return {
    allowed,
    /** The offered operations the profile has stored, before any edit. */
    saved,
    /** The operations to save; undefined when the draft keeps the stored ones the editor offers. */
    changes: operationInputsOf(allowed, { operations: saved }),
    toggle: (operation: string, checked: boolean) => {
      onEdit();
      setAllowed((current) => toggleOperation(current, operation, checked));
    },
    reset: (operation: string) => {
      onEdit();
      setAllowed((current) => resetOperation(current, operation, profile?.codeOperations ?? []));
    },
  };
}
