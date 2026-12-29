import type { RecordType } from "@getbroccoli/sdk/records";

import { moduleOfRecordType } from "../../records";
import type { CheckedAppPage } from "./checkAppPages";

/**
 * The only page whose path has one param, addressing one record of this type by its id, with that
 * param's name and the type's label; null when no page or several do.
 */
export function recordPageRoute(
  pages: readonly CheckedAppPage[],
  recordType: RecordType,
): { page: CheckedAppPage; paramName: string; label: string } | null {
  const moduleId = moduleOfRecordType(recordType);
  const routes = pages.flatMap((page) => {
    if (page.moduleId !== moduleId) return [];
    const names = page.segments.flatMap((segment) =>
      segment.kind === "param" ? [segment.name] : [],
    );
    const param = names.length === 1 ? page.recordParams[names[0]!] : undefined;
    const byId = param?.recordType === recordType && param.field === null;
    return byId && !param.many ? [{ page, paramName: names[0]!, label: param.label }] : [];
  });
  return routes.length === 1 ? routes[0]! : null;
}
