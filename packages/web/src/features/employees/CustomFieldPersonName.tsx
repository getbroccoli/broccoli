import { useCache } from "@broccoli/web-sdk/data";

import { cachedEmployeeName } from "./cache";

/** A person a custom field holds, by name once the list's `useCustomFieldPeople` loaded them. */
export function CustomFieldPersonName({ id }: { id: string }) {
  return cachedEmployeeName(useCache(), id) ?? id;
}
