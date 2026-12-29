import { invalidInput, parseUuid } from "@getbroccoli/sdk";
import { parseCalendarDate } from "@getbroccoli/sdk/dates";

import type { ClaimFilter } from "../db";
import type { ClaimStatus } from "../db";
import { CLAIM_RECORD_TYPE } from "./claimRecordType";

/** Which claims a list or a lines export keeps, as the screen sends them. */
export interface ClaimSelection {
  statuses?: readonly ClaimStatus[] | null;
  employeeIds?: readonly string[] | null;
  excludedEmployeeIds?: readonly string[] | null;
  submittedFrom?: string | null;
  submittedTo?: string | null;
  labelIds?: readonly string[] | null;
  excludedLabelIds?: readonly string[] | null;
  unlabelled?: boolean | null;
  labelled?: boolean | null;
}

/** The selection as a repository filter. An empty id list matches nothing. A bad id or date is refused. */
export function claimFilterOf(
  selection: ClaimSelection,
  readable: ClaimFilter["readable"],
): ClaimFilter {
  const labelIds = uuids("labelIds", selection.labelIds);
  const excludedLabelIds = uuids("excludedLabelIds", selection.excludedLabelIds);
  const unlabelled = selection.unlabelled === true;
  const labelled = selection.labelled === true;
  return {
    readable,
    statuses: selection.statuses ?? null,
    employeeIds: uuids("employeeIds", selection.employeeIds),
    excludedEmployeeIds: uuids("excludedEmployeeIds", selection.excludedEmployeeIds),
    submittedFrom: day("submittedFrom", selection.submittedFrom),
    submittedTo: day("submittedTo", selection.submittedTo),
    labels:
      labelIds || excludedLabelIds?.length || unlabelled || labelled
        ? {
            recordType: CLAIM_RECORD_TYPE,
            ...(labelIds ? { anyOf: labelIds } : {}),
            ...(excludedLabelIds?.length ? { noneOf: excludedLabelIds } : {}),
            ...(unlabelled ? { none: true as const } : {}),
            ...(labelled ? { mustHaveLabels: true as const } : {}),
          }
        : null,
  };
}

function uuids(field: string, ids: readonly string[] | null | undefined): string[] | null {
  if (ids == null) return null;
  const parsed = ids.map((id) => parseUuid(id));
  if (parsed.some((id) => id === null)) throw invalidInput([{ field, code: "invalid" }]);
  return parsed as string[];
}

function day(field: string, value: string | null | undefined): string | null {
  if (value == null) return null;
  if (!parseCalendarDate(value)) throw invalidInput([{ field, code: "invalid" }]);
  return value;
}
