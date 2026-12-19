import type { PageElement } from "@getbroccoli/web-sdk/pages";

import type { PortOf } from "./pageRecordChecks";

/**
 * Why a form or list that binds `change` to `saveField` cannot save: core needs the type's storage
 * to know the column of each field, and a form its record's id.
 */
export function saveFieldProblem(element: PageElement, portOf: PortOf): string | null {
  if (element.type === "RecordList") {
    const { recordType, bulkSetFields } = element.props;
    if (element.on?.change?.action !== "saveField" && !bulkSetFields) return null;
    return portOf(recordType)?.storage
      ? null
      : `binds change to saveField, but ${recordType} keeps no storage Broccoli can save`;
  }
  if (element.on?.change?.action !== "saveField") return null;
  if (element.type !== "RecordForm") return null;
  const { recordType, recordId } = element.props;
  if (recordId === undefined) return "binds change to saveField, which needs recordId";
  return portOf(recordType)?.storage
    ? null
    : `runs saveField for record type ${recordType}, which has no storage`;
}
