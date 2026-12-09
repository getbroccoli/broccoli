import { useCache } from "@getbroccoli/web-sdk/data";

import { t } from "@/i18n";

import { cachedEmployeeName } from "./cache";

/**
 * A person a custom field holds, by name once the list's `useCustomFieldPeople` loaded them:
 * blank while it loads, and unavailable if they were removed or the viewer may not see them.
 */
export function CustomFieldPersonName({ id, loading }: { id: string; loading: boolean }) {
  const name = cachedEmployeeName(useCache(), id);
  if (name || loading) return name;
  return <span className="text-muted-foreground">{t("people.column.personUnavailable")}</span>;
}
