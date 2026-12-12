import type { PageElement } from "@getbroccoli/web-sdk/pages";

import type { PortOf } from "./checkPageSpec";

/**
 * Why a form that binds `change` to `saveField` cannot save: core needs the record's id, and the
 * type's storage to know the column of each field.
 */
export function saveFieldProblem(element: PageElement, portOf: PortOf): string | null {
  if (element.type !== "RecordForm" || element.on?.change?.action !== "saveField") return null;
  const { recordType, recordId } = element.props;
  if (recordId === undefined) return "binds change to saveField, which needs recordId";
  return portOf(recordType)?.storage
    ? null
    : `runs saveField for record type ${recordType}, which has no storage`;
}
