import type { ManagementSearch } from "../managementSearch";

import { claimQueryOf, type ClaimViewName } from "./claimFilters";

export const CLAIM_RECORD_TYPE = "expenses.Claim";

/** The core export of one row per claim, for the same claims the list shows. */
export function claimExportOf(search: ManagementSearch, view: ClaimViewName) {
  const query = claimQueryOf(search, view);
  return {
    recordType: CLAIM_RECORD_TYPE,
    filter: [
      ...(query.statuses
        ? [{ field: "status", inJson: query.statuses.map((status) => status.toLowerCase()) }]
        : []),
      ...(query.employeeIds ? [{ field: "employee", inJson: query.employeeIds }] : []),
      ...(query.excludedEmployeeIds
        ? [{ field: "employee", notInJson: query.excludedEmployeeIds }]
        : []),
      ...(query.submittedFrom || query.submittedTo
        ? [
            {
              field: "submitted",
              ...(query.submittedFrom ? { fromJson: query.submittedFrom } : {}),
              ...(query.submittedTo ? { toJson: query.submittedTo } : {}),
            },
          ]
        : []),
      ...(query.labelIds ? [{ field: "labels", inJson: query.labelIds }] : []),
      ...(query.excludedLabelIds ? [{ field: "labels", notInJson: query.excludedLabelIds }] : []),
      ...(query.unlabelled ? [{ field: "labels", isEmpty: true }] : []),
      ...(query.labelled ? [{ field: "labels", isEmpty: false }] : []),
    ],
    fields: [
      "title",
      "employee",
      "submitted",
      "status",
      "paidOn",
      "paymentMethod",
      "paymentReference",
      "total",
    ],
  };
}
